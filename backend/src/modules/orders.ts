import { AFTER_PICKUP, canTransition } from '@bidmart/shared/orderFlow'
import type { OrderActor } from '@bidmart/shared/orderFlow'
import { qcChecklist } from '@bidmart/shared/qc'
import { RULES, cancellationFee, maskContacts, maxPointsForFee, pointsToRupees, protectionFee } from '@bidmart/shared/rules'
import type { OrderStatus } from '@bidmart/shared/types'
import { randomUUID } from 'node:crypto'
import { Router } from 'express'
import { Types } from 'mongoose'
import type { ClientSession } from 'mongoose'
import { z } from 'zod'
import { withTxn } from '../db/txn'
import { scheduleSettlement } from '../jobs/settlement'
import { HttpError, badRequest, conflict, notFound } from '../lib/errors'
import { logger } from '../lib/logger'
import { publicUser } from '../lib/serialize'
import { days } from '../lib/time'
import { canOperateIn, me, requireAuth } from '../middleware/auth'
import { body } from '../middleware/validate'
import { Listing, Order, Review, Thread, User } from '../models'
import type { OrderDoc, UserDoc } from '../models'
import { providers } from '../providers'
import { emitToUsers } from '../realtime/socket'
import { creditWallet, earnPoints, pointsBalance, returnPoints, spendPoints, spendWallet, walletBalance } from '../services/ledger'
import { systemMessage } from './threads'

type Effect = () => Promise<void>

/** Side effects (gateway calls, sockets, jobs) run only after the transaction commits, because
 *  `withTransaction` may run the callback more than once on a write conflict. */
async function runEffects(effects: Effect[]) {
  for (const fx of effects) {
    try {
      await fx()
    } catch (err) {
      // The database is already correct; a failed refund/payout call is retried by the settlement sweep.
      logger.error({ err }, 'post-commit effect failed')
    }
  }
}

const notify = (o: OrderDoc): Effect => async () => emitToUsers([String(o.buyerId), String(o.sellerId)], 'order:updated', { orderId: o.id, status: o.status })

function pushEvent(o: OrderDoc, status: OrderStatus, note?: string, by?: string) {
  o.status = status
  o.events.push({ status, at: new Date(), note, by })
}

// ---------- place order ----------

export const placeSchema = z.object({
  listingId: z.string().regex(/^[a-f\d]{24}$/),
  usePoints: z.number().int().min(0).multipleOf(10).default(0),
  useWallet: z.number().int().min(0).default(0),
  payMethod: z.string().min(2).max(40),
  address: z.string().trim().min(10).max(300).optional(),
})
export type PlaceInput = z.infer<typeof placeSchema>

export interface GatewayPayment {
  provider: string
  ref: string
  amount: number
}

/** Checks an order and works out what it costs. `gatewayAmount` is what the buyer pays by UPI/card. */
export async function quoteOrder(buyer: UserDoc, input: PlaceInput) {
  const l = await Listing.findById(input.listingId)
  if (!l || l.status !== 'live') throw conflict('This item is no longer available', 'not_live')
  if (l.sellerId.equals(buyer._id)) throw badRequest('You cannot buy your own listing', 'own_listing')
  const address = input.address ?? buyer.address
  if (!address) throw badRequest('Add a delivery address', 'address_required')

  // The price is never taken from the client: it is the agreed offer, else the asking price.
  const thread = await Thread.findOne({ listingId: l._id, buyerId: buyer._id })
  const price = thread?.agreedPrice ?? l.price
  const fee = l.sellerCoversFee ? 0 : protectionFee(price)
  const maxPoints = maxPointsForFee(fee, await pointsBalance(buyer._id))
  if (input.usePoints > maxPoints) throw badRequest(`You can use at most ${maxPoints} points on this order`, 'points_cap')
  const total = price + fee + RULES.deliveryFee - pointsToRupees(input.usePoints)
  if (input.useWallet > total) throw badRequest('Wallet amount is more than the order total', 'wallet_cap')
  if (input.useWallet > (await walletBalance(buyer._id))) throw badRequest('Not enough wallet balance', 'insufficient_wallet')
  return { listing: l, address, price, fee, total, gatewayAmount: total - input.useWallet }
}
type OrderQuote = Awaited<ReturnType<typeof quoteOrder>>

/**
 * Reserves the item and writes the order with money already held by the gateway (or none needed).
 * `orderId` is fixed up front, so running this twice for the same payment fails on the duplicate id
 * instead of creating a second order.
 */
export async function commitOrder(buyer: UserDoc, input: PlaceInput, q: OrderQuote, orderId: Types.ObjectId, paid?: GatewayPayment) {
  const l = q.listing
  const payment = paid && { ...paid, status: 'captured' as const }
  const order = await withTxn(async (session) => {
    const reserved = await Listing.findOneAndUpdate({ _id: l._id, status: 'live' }, { status: 'reserved' }, { session, returnDocument: 'after' })
    if (!reserved) throw conflict('This item was just bought by someone else', 'not_live')
    await spendPoints(buyer._id, input.usePoints, `Used on protection fee (₹${pointsToRupees(input.usePoints)} off)`, session, orderId)
    await spendWallet(buyer._id, input.useWallet, 'Used at checkout', session, orderId)
    const [o] = await Order.create(
      [{
        _id: orderId, listingId: l._id, buyerId: buyer._id, sellerId: l.sellerId, city: l.city, price: q.price, protectionFee: q.fee,
        deliveryFee: RULES.deliveryFee, feePaidBySeller: l.sellerCoversFee, pointsUsed: input.usePoints, walletUsed: input.useWallet,
        payMethod: input.payMethod, address: q.address, payment, status: 'placed',
        events: [{ status: 'placed', note: payment ? 'Payment held safely by the payment gateway' : 'Paid from BidMart wallet and points', by: buyer.id }],
        qc: qcChecklist(l.category).map((item) => ({ item, pass: true })),
      }],
      { session },
    )
    await systemMessage(l._id, buyer._id, 'Order placed. BidMart will pick the item up from the seller, check it and deliver it.', session)
    return o!
  })
  await runEffects([notify(order)])
  return order
}

/**
 * Direct order: used when nothing is left to pay by UPI/card (wallet and points cover it), or with the
 * mock gateway, which can charge on the server. With a real gateway the buyer goes through
 * POST /payments/checkout and the order is created when the payment is confirmed (modules/payments.ts).
 */
async function placeOrder(buyer: UserDoc, input: PlaceInput) {
  const q = await quoteOrder(buyer, input)
  const orderId = new Types.ObjectId()
  let payment: GatewayPayment | undefined
  if (q.gatewayAmount > 0) {
    if (!providers.payments.charge) throw new HttpError(402, 'Pay through checkout', 'checkout_required')
    // Charge first, then reserve. If the reservation fails (someone else bought it a moment earlier),
    // the charge is refunded straight away.
    const r = await providers.payments.charge({ amount: q.gatewayAmount, method: input.payMethod, purpose: 'order', reference: String(orderId) })
    if (r.status !== 'captured') throw new HttpError(402, 'Payment failed. You have not been charged', 'payment_failed')
    payment = { provider: providers.payments.name, ref: r.ref, amount: q.gatewayAmount }
  }
  try {
    return await commitOrder(buyer, input, q, orderId, payment)
  } catch (err) {
    if (payment) await providers.payments.refund(payment.ref, payment.amount, 'Order could not be placed').catch((e) => logger.error({ err: e, orderId: String(orderId) }, 'compensating refund failed'))
    throw err
  }
}

// ---------- money helpers (run inside a transaction) ----------

/**
 * Refunds the buyer minus `keepFee`. The fee comes out of the card/UPI part first; the wallet part
 * goes back to the wallet, the card/UPI part back to the original method (after commit), and spent
 * points are returned.
 */
async function refundBuyer(o: OrderDoc, reason: string, session: ClientSession, keepFee = 0): Promise<Effect[]> {
  const gatewayPaid = o.payment?.amount ?? 0
  const paid = gatewayPaid + o.walletUsed
  const fee = Math.min(keepFee, paid)
  const toGateway = Math.max(0, gatewayPaid - fee)
  const toWallet = paid - fee - toGateway
  await creditWallet(o.buyerId, toWallet, reason, session, o._id)
  if (o.pointsUsed) await returnPoints(o.buyerId, o.pointsUsed, 'Points returned: order refunded', session, o._id)
  if (toWallet) o.refunds.push({ amount: toWallet, to: 'wallet', reason, at: new Date() })
  if (!toGateway) return []

  const refundId = randomUUID()
  o.refunds.push({ amount: toGateway, to: 'source', reason, ref: `pending:${refundId}`, at: new Date() })
  o.set('payment.status', toGateway === gatewayPaid ? 'refunded' : 'partially_refunded')
  return [
    async () => {
      const r = await providers.payments.refund(o.payment!.ref!, toGateway, reason)
      await Order.updateOne({ _id: o._id, 'refunds.ref': `pending:${refundId}` }, { $set: { 'refunds.$.ref': r.ref } })
    },
  ]
}

/** Seller payout once the guarantee ends (or the buyer confirms). Idempotent: a completed order is skipped. */
export async function completeOrder(orderId: Types.ObjectId | string, by: string, note?: string, from: OrderStatus = 'delivered'): Promise<OrderDoc | null> {
  let effects: Effect[] = []
  const order = await withTxn(async (session) => {
    // The system only settles once the guarantee window has really ended (a delayed job may fire early
    // if the clock or schedule is off, or after a return was requested, which changes the status).
    const due = by === 'system' ? { settleAfter: { $lte: new Date() } } : {}
    const o = await Order.findOne({ _id: orderId, status: from, ...due }).session(session)
    if (!o) return null
    const payoutAmount = o.price - (o.feePaidBySeller ? protectionFee(o.price) : 0)
    pushEvent(o, 'completed', note ?? `₹${payoutAmount.toLocaleString('en-IN')} paid out to the seller`, by)
    o.payout = { amount: payoutAmount, to: 'bank', reason: 'Sale completed', at: new Date() }
    await o.save({ session })

    const l = await Listing.findByIdAndUpdate(o.listingId, { status: 'sold' }, { session, returnDocument: 'after' })
    await earnPoints(o.buyerId, RULES.points.perSaleEachSide, 'Sale completed (buyer)', session, o._id)
    await earnPoints(o.sellerId, RULES.points.perSaleEachSide, 'Sale completed (seller)', session, o._id)
    if (l?.extraDeposit) await creditWallet(o.sellerId, l.extraDeposit, 'Extra-listing deposit refunded: item sold', session, o._id)
    await User.updateOne({ _id: o.sellerId }, { $inc: { salesCount: 1 } }, { session })
    effects = [() => payoutSeller(o), notify(o)]
    return o
  })
  if (order) await runEffects(effects)
  return order
}

/** Sends the payout and stores the gateway reference. Also used by the sweep to retry failed payouts. */
export async function payoutSeller(o: OrderDoc) {
  if (!o.payout || o.payout.ref) return
  const seller = await User.findById(o.sellerId)
  const r = await providers.payments.payout({
    userId: String(o.sellerId),
    accountRef: seller?.payout?.ref ?? undefined,
    method: seller?.payout?.method ?? undefined,
    amount: o.payout.amount!,
    reference: String(o._id),
  })
  await Order.updateOne({ _id: o._id, 'payout.ref': { $exists: false } }, { $set: { 'payout.ref': r.ref } })
}

// ---------- status transitions ----------

const statusSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('pickup_scheduled'), slot: z.string().trim().min(3).max(80) }),
  z.object({ status: z.literal('picked_up') }),
  z.object({ status: z.literal('qc'), checks: z.array(z.object({ item: z.string().max(100), pass: z.boolean(), note: z.string().max(300).optional() })).min(1) }),
  z.object({ status: z.literal('out_for_delivery') }),
  z.object({ status: z.literal('delivered') }),
  z.object({ status: z.literal('return_picked_up') }),
  z.object({ status: z.literal('refunded') }),
  z.object({ status: z.literal('return_rejected'), note: z.string().trim().min(3).max(300) }),
])
type StatusInput = z.infer<typeof statusSchema>

function actorsFor(o: OrderDoc, u: UserDoc): OrderActor[] {
  const a: OrderActor[] = []
  if (o.buyerId.equals(u._id)) a.push('buyer')
  if (o.sellerId.equals(u._id)) a.push('seller')
  if (canOperateIn(u, o.city)) a.push('ops')
  return a
}

async function loadOrderFor(id: string, u: UserDoc, session?: ClientSession) {
  const o = await Order.findById(id).session(session ?? null)
  if (!o || actorsFor(o, u).length === 0) throw notFound('Order')
  return o
}

function assertCan(o: OrderDoc, u: UserDoc, to: OrderStatus) {
  const actors = actorsFor(o, u)
  if (!actors.some((a) => canTransition(o.status as OrderStatus, to, a))) throw conflict(`Order cannot move from ${o.status} to ${to}`, 'bad_transition')
}

/** One transaction per transition: load, check role and current status, apply, write money moves. */
async function transition(orderId: string, u: UserDoc, input: StatusInput | { status: 'confirm' } | { status: 'return'; reason: string } | { status: 'cancel' }) {
  if (input.status === 'confirm' || input.status === 'return_rejected') {
    const o = await loadOrderFor(orderId, u)
    assertCan(o, u, 'completed')
    const done =
      input.status === 'return_rejected'
        ? await completeOrder(o._id, u.id, `Return rejected after inspection: ${input.note}`, 'return_picked_up')
        : await completeOrder(o._id, u.id, 'Buyer confirmed: all good')
    if (!done) throw conflict('Order already moved on', 'bad_transition')
    return done
  }

  let effects: Effect[] = []
  const order = await withTxn(async (session) => {
    const o = await loadOrderFor(orderId, u, session)
    effects = []
    switch (input.status) {
      case 'pickup_scheduled':
        assertCan(o, u, 'pickup_scheduled')
        o.pickupSlot = input.slot
        pushEvent(o, 'pickup_scheduled', `Pickup: ${input.slot}`, u.id)
        break
      case 'picked_up':
        assertCan(o, u, 'picked_up')
        pushEvent(o, 'picked_up', 'Item collected from the seller', u.id)
        break
      case 'qc': {
        const passed = input.checks.every((c) => c.pass)
        assertCan(o, u, passed ? 'qc_passed' : 'qc_failed')
        o.set('qc', input.checks)
        if (passed) {
          pushEvent(o, 'qc_passed', 'All quality checks passed', u.id)
        } else {
          pushEvent(o, 'qc_failed', 'Quality check failed; item returned to the seller', u.id)
          effects.push(...(await refundBuyer(o, 'Full refund: item failed the quality check', session)))
          await Listing.updateOne({ _id: o.listingId }, { status: 'live' }, { session })
        }
        break
      }
      case 'out_for_delivery':
        assertCan(o, u, 'out_for_delivery')
        pushEvent(o, 'out_for_delivery', undefined, u.id)
        break
      case 'delivered':
        assertCan(o, u, 'delivered')
        o.deliveredAt = new Date()
        o.settleAfter = new Date(Date.now() + days(RULES.guaranteeDays))
        pushEvent(o, 'delivered', `${RULES.guaranteeDays}-day guarantee started`, u.id)
        effects.push(() => scheduleSettlement(o.id, o.settleAfter!))
        break
      case 'return': {
        assertCan(o, u, 'return_requested')
        if (!o.settleAfter || o.settleAfter.getTime() < Date.now()) throw conflict('The 3-day return window has ended', 'guarantee_over')
        o.returnReason = maskContacts(input.reason).text
        pushEvent(o, 'return_requested', o.returnReason, u.id)
        break
      }
      case 'return_picked_up':
        assertCan(o, u, 'return_picked_up')
        pushEvent(o, 'return_picked_up', 'Return collected from the buyer', u.id)
        break
      case 'refunded':
        assertCan(o, u, 'refunded')
        pushEvent(o, 'refunded', 'Return checked and approved', u.id)
        effects.push(...(await refundBuyer(o, `Full refund: return approved under the ${RULES.guaranteeDays}-day guarantee`, session)))
        await Listing.updateOne({ _id: o.listingId }, { status: 'live' }, { session })
        break
      case 'cancel': {
        assertCan(o, u, 'cancelled')
        const fee = AFTER_PICKUP.includes(o.status as OrderStatus) ? cancellationFee(o.price) : 0
        o.cancellationFee = fee
        pushEvent(o, 'cancelled', fee ? `Cancelled after pickup: ₹${fee} cancellation fee` : 'Cancelled before pickup: full refund', u.id)
        effects.push(...(await refundBuyer(o, fee ? `Refund after ₹${fee} cancellation fee` : 'Full refund: order cancelled before pickup', session, fee)))
        await Listing.updateOne({ _id: o.listingId }, { status: 'live' }, { session })
        break
      }
    }
    await o.save({ session })
    return o
  })
  await runEffects([...effects, notify(order)])
  return order
}

// ---------- review ----------

const reviewSchema = z.object({ stars: z.number().int().min(1).max(5), match: z.enum(['yes', 'partly', 'no']), text: z.string().trim().max(1000).default('') })

async function addReview(orderId: string, u: UserDoc, input: z.infer<typeof reviewSchema>) {
  return withTxn(async (session) => {
    const o = await Order.findOneAndUpdate({ _id: orderId, buyerId: u._id, status: 'completed', reviewed: false }, { reviewed: true }, { session, returnDocument: 'after' })
    if (!o) throw conflict('Only the buyer can review, once, after the order is completed', 'cannot_review')
    const [review] = await Review.create([{ listingId: o.listingId, orderId: o._id, buyerId: u._id, sellerId: o.sellerId, stars: input.stars, match: input.match, text: maskContacts(input.text).text }], { session })
    // Running average, updated atomically with the review so the seller card never drifts.
    await User.updateOne({ _id: o.sellerId }, [
      { $set: { rating: { $round: [{ $divide: [{ $add: [{ $multiply: ['$rating', '$ratingCount'] }, input.stars] }, { $add: ['$ratingCount', 1] }] }, 2] }, ratingCount: { $add: ['$ratingCount', 1] } } },
    ], { session, updatePipeline: true })
    await earnPoints(u._id, RULES.points.review, 'Review posted', session, o._id)
    return review!
  })
}

// ---------- routes ----------

export async function orderView(o: OrderDoc) {
  const [listing, buyer, seller] = await Promise.all([Listing.findById(o.listingId, { title: 1, photos: 1, category: 1, area: 1 }), User.findById(o.buyerId), User.findById(o.sellerId)])
  return { ...o.toJSON(), listing, buyer: buyer && publicUser(buyer), seller: seller && publicUser(seller) }
}

export const ordersRouter = Router()
ordersRouter.use(requireAuth)

ordersRouter.post('/', body(placeSchema), async (req, res) => {
  res.status(201).json(await placeOrder(me(req), req.body))
})

ordersRouter.get('/:id', async (req, res) => {
  res.json(await orderView(await loadOrderFor(String(req.params.id), me(req))))
})

ordersRouter.patch('/:id/status', body(statusSchema), async (req, res) => {
  res.json(await transition(String(req.params.id), me(req), req.body))
})

ordersRouter.post('/:id/confirm', async (req, res) => {
  res.json(await transition(String(req.params.id), me(req), { status: 'confirm' }))
})

ordersRouter.post('/:id/return', body(z.object({ reason: z.string().trim().min(5).max(500) })), async (req, res) => {
  res.json(await transition(String(req.params.id), me(req), { status: 'return', reason: req.body.reason }))
})

ordersRouter.post('/:id/cancel', async (req, res) => {
  res.json(await transition(String(req.params.id), me(req), { status: 'cancel' }))
})

ordersRouter.post('/:id/review', body(reviewSchema), async (req, res) => {
  res.status(201).json(await addReview(String(req.params.id), me(req), req.body))
})
