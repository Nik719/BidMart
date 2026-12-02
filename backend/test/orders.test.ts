import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { settleDueOrders } from '../src/jobs/settlement'
import { Listing, Order, PointsEntry, User, WalletEntry } from '../src/models'
import { setProviders } from '../src/providers'
import { MockPaymentGateway } from '../src/providers/mock'
import type { TestUser } from './helpers'
import { api, balance, liveListing, login, ops, seller, useDb } from './helpers'

useDb()

/** Records every gateway call so tests can check refunds and payouts. */
class SpyGateway extends MockPaymentGateway {
  calls: { op: string; amount: number }[] = []
  override async charge(req: Parameters<MockPaymentGateway['charge']>[0]) {
    this.calls.push({ op: 'charge', amount: req.amount })
    return super.charge(req)
  }
  override async refund(ref: string, amount: number) {
    this.calls.push({ op: 'refund', amount })
    return super.refund(ref, amount)
  }
  override async payout(input: Parameters<MockPaymentGateway['payout']>[0]) {
    this.calls.push({ op: 'payout', amount: input.amount })
    return super.payout(input)
  }
}

let gw: SpyGateway
beforeEach(() => {
  gw = new SpyGateway()
  setProviders({ payments: gw })
})
afterEach(() => setProviders({ payments: new MockPaymentGateway() }))

interface World {
  s: TestUser
  b: TestUser
  o: TestUser
  listingId: string
}

async function world(price = 30000, sellerFields: Record<string, unknown> = {}): Promise<World> {
  const s = await seller(sellerFields)
  const o = await ops()
  const b = await login()
  const listingId = await liveListing(s, o, { price })
  return { s, b, o, listingId }
}

async function give(u: TestUser, { wallet = 0, points = 0 }) {
  if (wallet) await WalletEntry.create({ userId: u.id, amount: wallet, reason: 'test' })
  if (points) await PointsEntry.create({ userId: u.id, points, reason: 'test', expiresAt: new Date(Date.now() + 1e10) })
}

const step = (_w: World, who: TestUser, orderId: string, payload: object, expect = 200) => api().patch(`/orders/${orderId}/status`).set(who.auth).send(payload).expect(expect)

async function toDelivered(w: World, orderId: string) {
  await step(w, w.s, orderId, { status: 'pickup_scheduled', slot: 'Tomorrow 10-12' })
  await step(w, w.o, orderId, { status: 'picked_up' })
  await step(w, w.o, orderId, { status: 'qc', checks: [{ item: 'Screen', pass: true }] })
  await step(w, w.o, orderId, { status: 'out_for_delivery' })
  return step(w, w.o, orderId, { status: 'delivered' })
}

describe('managed order flow', () => {
  it('runs placed -> delivered -> completed, pays the seller and awards points', async () => {
    const w = await world()
    await give(w.b, { wallet: 99, points: 500 })

    await api().post('/orders').set(w.b.auth).send({ listingId: w.listingId, payMethod: 'upi', usePoints: 5000 }).expect(400) // over the 50% cap / balance
    const placed = await api().post('/orders').set(w.b.auth).send({ listingId: w.listingId, payMethod: 'upi', usePoints: 500, useWallet: 99 }).expect(201)
    const id = placed.body.id
    expect(placed.body).toMatchObject({ price: 30000, protectionFee: 999, deliveryFee: 99, status: 'placed', city: 'bengaluru' })
    expect(placed.body.payment.amount).toBe(30000 + 999 + 99 - 50 - 99)
    expect(await balance(w.b)).toMatchObject({ walletBalance: 0, pointsBalance: 0 })

    // Role checks: the buyer cannot run ops steps; ops from another city cannot see the order.
    await step(w, w.b, id, { status: 'picked_up' }, 409)
    const otherOps = await ops(['mumbai'])
    await step(w, otherOps, id, { status: 'picked_up' }, 404)
    await step(w, w.o, id, { status: 'picked_up' }, 409) // pickup not scheduled yet

    const delivered = await toDelivered(w, id)
    expect(delivered.body.settleAfter).toBeTruthy()
    await api().post(`/orders/${id}/confirm`).set(w.s.auth).expect(409) // only the buyer confirms
    const done = await api().post(`/orders/${id}/confirm`).set(w.b.auth).expect(200)
    expect(done.body.status).toBe('completed')

    const o = await Order.findById(id)
    expect(o!.payout!.amount).toBe(30000)
    expect(o!.payout!.ref).toMatch(/^pout_mock_/)
    expect((await Listing.findById(w.listingId))!.status).toBe('sold')
    expect((await balance(w.b)).pointsBalance).toBe(50)
    expect((await balance(w.s)).pointsBalance).toBe(100) // first listing + sale
    expect((await User.findById(w.s.id))!.salesCount).toBe(1)

    const r = await api().post(`/orders/${id}/review`).set(w.b.auth).send({ stars: 4, match: 'yes', text: 'As described' })
    expect(r.body).toMatchObject({ stars: 4 })
    await api().post(`/orders/${id}/review`).set(w.b.auth).send({ stars: 4, match: 'yes' }).expect(409)
    expect((await User.findById(w.s.id))!).toMatchObject({ rating: 4, ratingCount: 1 })
    expect((await balance(w.b)).pointsBalance).toBe(70)
  })

  it('takes the protection fee from the payout when the seller covers it', async () => {
    const s = await seller()
    const o = await ops()
    const b = await login()
    const listingId = await liveListing(s, o, { price: 10000, sellerCoversFee: true })
    const placed = await api().post('/orders').set(b.auth).send({ listingId, payMethod: 'upi' }).expect(201)
    expect(placed.body.protectionFee).toBe(0)
    await toDelivered({ s, o, b, listingId }, placed.body.id)
    await api().post(`/orders/${placed.body.id}/confirm`).set(b.auth).expect(200)
    expect((await Order.findById(placed.body.id))!.payout!.amount).toBe(10000 - 500)
  })

  it('refunds in full when the quality check fails', async () => {
    const w = await world()
    await give(w.b, { wallet: 1000, points: 100 })
    const { body } = await api().post('/orders').set(w.b.auth).send({ listingId: w.listingId, payMethod: 'upi', usePoints: 100, useWallet: 1000 }).expect(201)
    await step(w, w.s, body.id, { status: 'pickup_scheduled', slot: 'Today 4-6' })
    await step(w, w.o, body.id, { status: 'picked_up' })
    const failed = await step(w, w.o, body.id, { status: 'qc', checks: [{ item: 'Screen', pass: true }, { item: 'IMEI', pass: false, note: 'blacklisted' }] })
    expect(failed.body.status).toBe('qc_failed')
    expect(await balance(w.b)).toMatchObject({ walletBalance: 1000, pointsBalance: 100 })
    expect(gw.calls.filter((c) => c.op === 'refund').map((c) => c.amount)).toEqual([body.payment.amount])
    expect((await Listing.findById(w.listingId))!.status).toBe('live')
  })

  it('cancels for free before pickup and with a capped fee after', async () => {
    const w = await world()
    const first = await api().post('/orders').set(w.b.auth).send({ listingId: w.listingId, payMethod: 'upi' }).expect(201)
    await api().post(`/orders/${first.body.id}/cancel`).set(w.b.auth).expect(200)
    expect(gw.calls.at(-1)).toEqual({ op: 'refund', amount: first.body.payment.amount })

    const second = await api().post('/orders').set(w.b.auth).send({ listingId: w.listingId, payMethod: 'upi' }).expect(201)
    await step(w, w.s, second.body.id, { status: 'pickup_scheduled', slot: 'Today 4-6' })
    await step(w, w.o, second.body.id, { status: 'picked_up' })
    const c = await api().post(`/orders/${second.body.id}/cancel`).set(w.b.auth).expect(200)
    expect(c.body.cancellationFee).toBe(4000) // 30% of 30,000 = 9,000, capped at 4,000
    expect(gw.calls.at(-1)).toEqual({ op: 'refund', amount: second.body.payment.amount - 4000 })
    await api().post(`/orders/${second.body.id}/cancel`).set(w.b.auth).expect(409)
  })

  it('handles a return inside the 3-day guarantee, and refuses one after it', async () => {
    const w = await world()
    const { body } = await api().post('/orders').set(w.b.auth).send({ listingId: w.listingId, payMethod: 'upi' }).expect(201)
    await toDelivered(w, body.id)
    await api().post(`/orders/${body.id}/return`).set(w.b.auth).send({ reason: 'Battery health is 70%, listing said 88%' }).expect(200)
    await step(w, w.o, body.id, { status: 'return_picked_up' })
    const refunded = await step(w, w.o, body.id, { status: 'refunded' })
    expect(refunded.body.status).toBe('refunded')
    expect(gw.calls.at(-1)).toEqual({ op: 'refund', amount: body.payment.amount })

    const again = await api().post('/orders').set(w.b.auth).send({ listingId: w.listingId, payMethod: 'upi' }).expect(201)
    await toDelivered(w, again.body.id)
    await Order.updateOne({ _id: again.body.id }, { settleAfter: new Date(Date.now() - 1000) })
    const late = await api().post(`/orders/${again.body.id}/return`).set(w.b.auth).send({ reason: 'Changed my mind' }).expect(409)
    expect(late.body.code).toBe('guarantee_over')
  })

  it('pays the seller automatically when the guarantee ends', async () => {
    const w = await world()
    const due = await api().post('/orders').set(w.b.auth).send({ listingId: w.listingId, payMethod: 'upi' }).expect(201)
    await toDelivered(w, due.body.id)
    const w2 = await world()
    const notDue = await api().post('/orders').set(w2.b.auth).send({ listingId: w2.listingId, payMethod: 'upi' }).expect(201)
    await toDelivered(w2, notDue.body.id)

    await Order.updateOne({ _id: due.body.id }, { settleAfter: new Date(Date.now() - 1000) })
    // Other tests in this file may leave due orders too, so check these two orders specifically.
    expect(await settleDueOrders()).toBeGreaterThanOrEqual(1)
    expect((await Order.findById(due.body.id))!.status).toBe('completed')
    expect((await Order.findById(due.body.id))!.payout!.ref).toMatch(/^pout_mock_/)
    expect((await Order.findById(notDue.body.id))!.status).toBe('delivered')
    expect(await settleDueOrders()).toBe(0) // idempotent: nothing left to pay twice
  })
})

describe('concurrency', () => {
  it('lets only one of two simultaneous buyers win, and refunds the other', async () => {
    const w = await world()
    const b2 = await login()
    const results = await Promise.all([w.b, b2].map((b) => api().post('/orders').set(b.auth).send({ listingId: w.listingId, payMethod: 'upi' })))
    expect(results.map((r) => r.status).sort()).toEqual([201, 409])
    expect(gw.calls.filter((c) => c.op === 'charge')).toHaveLength(2)
    expect(gw.calls.filter((c) => c.op === 'refund')).toHaveLength(1)
    expect(await Order.countDocuments({ listingId: w.listingId })).toBe(1)
  })

  it('never spends the same wallet balance twice', async () => {
    const s = await seller()
    const o = await ops()
    const b = await login()
    const a = await liveListing(s, o, { price: 1000 })
    const c = await liveListing(s, o, { price: 1000 })
    await give(b, { wallet: 500 })
    const results = await Promise.all([a, c].map((listingId) => api().post('/orders').set(b.auth).send({ listingId, payMethod: 'upi', useWallet: 500 })))
    expect(results.map((r) => r.status).sort()).toEqual([201, 400])
    expect((await balance(b)).walletBalance).toBe(0)
  })
})
