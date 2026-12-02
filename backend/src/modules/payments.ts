// Checkout with a real payment gateway (Razorpay), in three steps:
//   1. POST /payments/checkout   the API checks the order or listing, opens a gateway order for the amount
//                                and returns what the browser needs to open the gateway's checkout.
//   2. The buyer pays in the gateway's checkout (UPI, card, netbanking). It returns a signed proof.
//   3. POST /payments/:id/confirm the API verifies the proof with the gateway and creates the order/listing.
// The gateway also sends a signed webhook (POST /webhooks/payments). If the browser closes before step 3,
// the webhook creates the order instead. Whichever comes first wins; the other sees it already done.
import express, { Router } from 'express'
import { Types } from 'mongoose'
import { z } from 'zod'
import { HttpError, badRequest, conflict, notFound } from '../lib/errors'
import { logger } from '../lib/logger'
import { me, requireAuth } from '../middleware/auth'
import { body } from '../middleware/validate'
import { Listing, Order, PaymentIntent, User, WebhookEvent } from '../models'
import type { PaymentIntentDoc } from '../models'
import { providers } from '../providers'
import type { PaymentEvent } from '../providers/types'
import { commitListing, createSchema, quoteListing } from './listings'
import type { CreateListingInput } from './listings'
import { commitOrder, placeSchema, quoteOrder } from './orders'
import type { PlaceInput } from './orders'

/** A captured payment whose order was not written within this time is picked up by the sweep. */
const RECOVER_AFTER_MS = 5 * 60_000

const checkoutSchema = z.discriminatedUnion('purpose', [
  z.object({ purpose: z.literal('order'), order: placeSchema }),
  z.object({ purpose: z.literal('listing_deposit'), listing: createSchema }),
])

const intentView = (i: PaymentIntentDoc) => ({ id: i.id as string, purpose: i.purpose, amount: i.amount, status: i.status, resultId: String(i.resultId), error: i.error ?? undefined })

async function openCheckout(userId: string, input: z.infer<typeof checkoutSchema>) {
  const user = await User.findById(userId)
  if (!user) throw notFound('User')
  let amount: number
  let stored: PlaceInput | CreateListingInput
  if (input.purpose === 'order') {
    const q = await quoteOrder(user, input.order)
    if (q.gatewayAmount <= 0) throw badRequest('Nothing to pay by UPI or card. Place the order directly', 'nothing_to_pay')
    amount = q.gatewayAmount
    stored = input.order
  } else {
    const q = await quoteListing(user, input.listing)
    if (!q.deposit) throw badRequest('No deposit is due for this listing. Create it directly', 'nothing_to_pay')
    amount = q.deposit
    stored = input.listing
  }
  const resultId = new Types.ObjectId()
  const gw = await providers.payments.createOrder({ amount, purpose: input.purpose, reference: String(resultId), customer: { name: user.name || undefined, phone: user.phone } })
  const intent = await PaymentIntent.create({ userId: user._id, purpose: input.purpose, amount, provider: providers.payments.name, gatewayOrderRef: gw.ref, resultId, input: stored })
  return { ...intentView(intent), checkout: gw.checkout }
}

/**
 * Creates the order or listing for a captured payment, exactly once. Safe to call from the browser's
 * confirmation, the webhook and the recovery sweep at the same time: only the caller that moves the
 * intent from 'created' to 'paid' does the work.
 */
export async function settleIntent(gatewayOrderRef: string, paymentRef: string): Promise<PaymentIntentDoc | null> {
  const claimed = await PaymentIntent.findOneAndUpdate({ gatewayOrderRef, status: 'created' }, { status: 'paid', paymentRef, paidAt: new Date() }, { returnDocument: 'after' })
  if (!claimed) return PaymentIntent.findOne({ gatewayOrderRef })
  return fulfil(claimed)
}

async function fulfil(intent: PaymentIntentDoc): Promise<PaymentIntentDoc> {
  const user = await User.findById(intent.userId)
  try {
    if (!user) throw notFound('User')
    if (intent.purpose === 'order') {
      if (!(await Order.exists({ _id: intent.resultId }))) {
        const input = intent.input as PlaceInput
        const q = await quoteOrder(user, input)
        // Wallet, points or the agreed price changed between checkout and payment: do not guess, refund.
        if (q.gatewayAmount !== intent.amount) throw conflict('The order total changed while you were paying', 'amount_changed')
        await commitOrder(user, input, q, intent.resultId, { provider: intent.provider, ref: intent.paymentRef!, amount: intent.amount })
      }
    } else {
      if (!(await Listing.exists({ _id: intent.resultId }))) {
        const input = intent.input as CreateListingInput
        const q = await quoteListing(user, input)
        if (q.deposit !== intent.amount) throw conflict('The deposit changed while you were paying', 'amount_changed')
        await commitListing(user, input, q, intent.resultId, intent.paymentRef!)
      }
    }
    intent.status = 'fulfilled'
    intent.error = undefined
    await intent.save()
    return intent
  } catch (err) {
    if ((err as { code?: number }).code === 11000) {
      // Another worker created it a moment earlier.
      intent.status = 'fulfilled'
      await intent.save()
      return intent
    }
    // Infrastructure errors (database down) leave the intent 'paid' for the recovery sweep to retry.
    if (!(err instanceof HttpError)) throw err
    // The buyer paid but the order cannot be created (item sold, balance changed): refund in full.
    intent.error = err.message
    try {
      const r = await providers.payments.refund(intent.paymentRef!, intent.amount, `Not placed: ${err.message}`)
      intent.status = 'refunded'
      intent.refundRef = r.ref
    } catch (refundErr) {
      // Stays 'paid'; the sweep tries again.
      logger.error({ err: refundErr, intentId: intent.id }, 'refund for unplaced order failed')
    }
    await intent.save()
    return intent
  }
}

/** Picks up captured payments whose order was never written (crash, failed refund). Run by the settlement sweep. */
export async function recoverPaidIntents(): Promise<number> {
  const stuck = await PaymentIntent.find({ status: 'paid', paidAt: { $lte: new Date(Date.now() - RECOVER_AFTER_MS) } }).limit(200)
  for (const i of stuck) await fulfil(i).catch((err) => logger.error({ err, intentId: i.id }, 'payment recovery failed'))
  return stuck.length
}

async function handleEvent(ev: PaymentEvent) {
  switch (ev.type) {
    case 'payment.captured': {
      const intent = await PaymentIntent.findOne({ gatewayOrderRef: ev.orderRef })
      if (!intent) return logger.warn({ orderRef: ev.orderRef }, 'captured payment for an unknown checkout')
      if (ev.amount !== intent.amount) return logger.error({ intentId: intent.id, paid: ev.amount, expected: intent.amount }, 'captured amount does not match checkout')
      await settleIntent(ev.orderRef, ev.paymentRef)
      return
    }
    case 'payment.failed':
      return logger.info({ orderRef: ev.orderRef, reason: ev.reason }, 'payment attempt failed')
    case 'refund.processed':
    case 'refund.failed':
      await Order.updateOne({ 'refunds.ref': ev.refundRef }, { $set: { 'refunds.$.status': ev.type === 'refund.processed' ? 'processed' : 'failed' } })
      if (ev.type === 'refund.failed') logger.error({ refundRef: ev.refundRef }, 'refund failed at the gateway: needs ops')
      return
    case 'payout.processed':
    case 'payout.reversed':
    case 'payout.failed': {
      const status = ev.type.split('.')[1]
      await Order.updateOne({ 'payout.ref': ev.payoutRef }, { $set: { 'payout.status': status, 'payout.failure': ev.reason } })
      if (status !== 'processed') logger.error({ payoutRef: ev.payoutRef, reason: ev.reason }, 'seller payout did not go through: needs ops')
      return
    }
    case 'ignored':
      return
  }
}

// ---------- routes ----------

export const paymentsRouter = Router()
paymentsRouter.use(requireAuth)

paymentsRouter.post('/checkout', body(checkoutSchema), async (req, res) => {
  res.status(201).json(await openCheckout(me(req).id, req.body))
})

paymentsRouter.get('/:id', async (req, res) => {
  const i = await PaymentIntent.findOne({ _id: req.params.id, userId: me(req)._id })
  if (!i) throw notFound('Payment')
  res.json(intentView(i))
})

const confirmSchema = z.object({ orderRef: z.string().min(4).max(64), paymentRef: z.string().min(4).max(64), signature: z.string().min(8).max(256) })

paymentsRouter.post('/:id/confirm', body(confirmSchema), async (req, res) => {
  const input = req.body as z.infer<typeof confirmSchema>
  let i = await PaymentIntent.findOne({ _id: req.params.id, userId: me(req)._id })
  if (!i || i.gatewayOrderRef !== input.orderRef) throw notFound('Payment')
  if (i.status === 'created') {
    let r
    try {
      r = await providers.payments.verifyPayment(input, i.amount)
    } catch (err) {
      logger.warn({ err, intentId: i.id }, 'payment proof rejected')
      throw badRequest('Could not verify this payment', 'bad_signature')
    }
    // The buyer can try again in the same checkout; the intent stays open.
    if (r.status !== 'captured') throw new HttpError(402, 'Payment did not go through. You have not been charged', 'payment_failed')
    i = (await settleIntent(i.gatewayOrderRef, r.ref)) ?? i
  }
  // The webhook may be creating the order right now; give it a moment instead of making the browser poll.
  for (let n = 0; i.status === 'paid' && n < 10; n++) {
    await new Promise((ok) => setTimeout(ok, 300))
    i = (await PaymentIntent.findById(i._id)) ?? i
  }
  if (i.status === 'refunded') throw conflict(`${i.error ?? 'Could not complete'}. Your payment has been refunded in full`, 'refunded')
  res.status(i.status === 'fulfilled' ? 200 : 202).json(intentView(i))
})

/** Gateway webhooks. Mounted before express.json because the signature covers the exact raw bytes. */
export const webhooksRouter = Router()
webhooksRouter.post('/payments', express.raw({ type: '*/*', limit: '1mb' }), async (req, res) => {
  let ev: PaymentEvent
  try {
    ev = providers.payments.parseWebhook(Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0), req.headers)
  } catch (err) {
    logger.warn({ err }, 'webhook rejected')
    return void res.status(400).json({ message: 'Invalid signature', code: 'bad_signature' })
  }
  try {
    await WebhookEvent.create({ _id: ev.id, type: ev.type })
  } catch (err) {
    if ((err as { code?: number }).code === 11000) return void res.json({ ok: true, duplicate: true })
    throw err
  }
  try {
    await handleEvent(ev)
  } catch (err) {
    // Forget the id so the gateway's retry is processed again.
    await WebhookEvent.deleteOne({ _id: ev.id })
    throw err
  }
  res.json({ ok: true })
})
