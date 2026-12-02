import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Listing, Order, PaymentIntent, User } from '../src/models'
import { setProviders } from '../src/providers'
import { MockPaymentGateway, mockSignature } from '../src/providers/mock'
import type { TestUser } from './helpers'
import { api, listingInput, liveListing, login, ops, seller, useDb } from './helpers'

useDb()

/** The mock gateway without server-side charging, so the API behaves as it does with Razorpay. */
class CheckoutOnlyGateway extends MockPaymentGateway {
  refunds: { ref: string; amount: number }[] = []
  override async refund(ref: string, amount: number) {
    this.refunds.push({ ref, amount })
    return super.refund(ref, amount)
  }
}
// Remove the inline charge so callers must go through checkout.
Object.defineProperty(CheckoutOnlyGateway.prototype, 'charge', { value: undefined })

let gw: CheckoutOnlyGateway
beforeEach(() => {
  gw = new CheckoutOnlyGateway()
  setProviders({ payments: gw })
})
afterEach(() => setProviders({ payments: new MockPaymentGateway() }))

async function world() {
  const [s, b, o] = await Promise.all([seller(), login(), ops()])
  const listingId = await liveListing(s, o, { price: 10000 })
  return { s, b, o, listingId }
}

const checkout = (b: TestUser, listingId: string, over: Record<string, unknown> = {}) =>
  api().post('/payments/checkout').set(b.auth).send({ purpose: 'order', order: { listingId, payMethod: 'upi', ...over } })

const proof = (orderRef: string, paymentRef = 'pay_mock_1') => ({ orderRef, paymentRef, signature: mockSignature(orderRef, paymentRef) })

const webhook = (event: unknown) => api().post('/webhooks/payments').set('x-mock-webhook', 'ok').set('Content-Type', 'application/json').send(JSON.stringify(event))

describe('checkout with a gateway that needs the buyer to pay in its widget', () => {
  it('refuses a direct order that needs a card/UPI payment', async () => {
    const w = await world()
    const r = await api().post('/orders').set(w.b.auth).send({ listingId: w.listingId, payMethod: 'upi' }).expect(402)
    expect(r.body.code).toBe('checkout_required')
  })

  it('opens a checkout, verifies the payment and creates the order once', async () => {
    const w = await world()
    const c = await checkout(w.b, w.listingId).expect(201)
    // 10000 + 500 protection fee + 99 delivery
    expect(c.body).toMatchObject({ purpose: 'order', amount: 10599, status: 'created', checkout: { provider: 'mock' } })
    const orderRef = c.body.checkout.orderId as string

    await api().post(`/payments/${c.body.id}/confirm`).set(w.b.auth).send({ ...proof(orderRef), signature: 'forged-signature' }).expect(400)
    const ok = await api().post(`/payments/${c.body.id}/confirm`).set(w.b.auth).send(proof(orderRef)).expect(200)
    expect(ok.body).toMatchObject({ status: 'fulfilled', resultId: c.body.resultId })

    const order = await api().get(`/orders/${ok.body.resultId}`).set(w.b.auth).expect(200)
    expect(order.body).toMatchObject({ status: 'placed', price: 10000, payment: { provider: 'mock', ref: 'pay_mock_1', amount: 10599, status: 'captured' } })
    expect((await Listing.findById(w.listingId))!.status).toBe('reserved')

    // A second confirmation (double click, retry) returns the same order.
    const again = await api().post(`/payments/${c.body.id}/confirm`).set(w.b.auth).send(proof(orderRef)).expect(200)
    expect(again.body.resultId).toBe(ok.body.resultId)
    expect(await Order.countDocuments({ listingId: w.listingId })).toBe(1)
  })

  it("only lets the buyer see and confirm their own checkout", async () => {
    const w = await world()
    const c = await checkout(w.b, w.listingId).expect(201)
    const other = await login()
    await api().get(`/payments/${c.body.id}`).set(other.auth).expect(404)
    await api().post(`/payments/${c.body.id}/confirm`).set(other.auth).send(proof(c.body.checkout.orderId)).expect(404)
  })

  it('creates the order from the webhook when the browser never comes back, and ignores repeats', async () => {
    const w = await world()
    const c = await checkout(w.b, w.listingId).expect(201)
    const orderRef = c.body.checkout.orderId as string
    const event = { type: 'payment.captured', id: `evt_${orderRef}`, orderRef, paymentRef: 'pay_hook_1', amount: 10599 }

    await api().post('/webhooks/payments').set('Content-Type', 'application/json').send(JSON.stringify(event)).expect(400) // unsigned
    await webhook(event).expect(200)
    const dup = await webhook(event).expect(200)
    expect(dup.body.duplicate).toBe(true)

    const status = await api().get(`/payments/${c.body.id}`).set(w.b.auth).expect(200)
    expect(status.body.status).toBe('fulfilled')
    expect(await Order.countDocuments({ listingId: w.listingId })).toBe(1)
    // The browser's late confirmation just returns the existing order.
    const late = await api().post(`/payments/${c.body.id}/confirm`).set(w.b.auth).send(proof(orderRef, 'pay_hook_1')).expect(200)
    expect(late.body.resultId).toBe(c.body.resultId)
  })

  it('ignores a webhook whose amount does not match the checkout', async () => {
    const w = await world()
    const c = await checkout(w.b, w.listingId).expect(201)
    const orderRef = c.body.checkout.orderId as string
    await webhook({ type: 'payment.captured', id: 'evt_short', orderRef, paymentRef: 'pay_x', amount: 1 }).expect(200)
    expect((await PaymentIntent.findById(c.body.id))!.status).toBe('created')
  })

  it('refunds in full when the item sells to someone else while the buyer is paying', async () => {
    const w = await world()
    const b2 = await login()
    const c1 = await checkout(w.b, w.listingId).expect(201)
    const c2 = await checkout(b2, w.listingId).expect(201)
    await api().post(`/payments/${c1.body.id}/confirm`).set(w.b.auth).send(proof(c1.body.checkout.orderId, 'pay_first')).expect(200)
    const lost = await api().post(`/payments/${c2.body.id}/confirm`).set(b2.auth).send(proof(c2.body.checkout.orderId, 'pay_second')).expect(409)
    expect(lost.body.code).toBe('refunded')
    expect(gw.refunds).toEqual([{ ref: 'pay_second', amount: 10599 }])
    expect((await PaymentIntent.findById(c2.body.id))!.status).toBe('refunded')
  })

  it('sends nothing to the gateway when wallet and points cover the order', async () => {
    const w = await world()
    const r = await checkout(w.b, w.listingId, { useWallet: 0 })
    expect(r.status).toBe(201)
    // Give the buyer enough wallet money: then checkout says there is nothing to pay.
    const { creditWallet } = await import('../src/services/ledger')
    const { withTxn } = await import('../src/db/txn')
    await withTxn((s) => creditWallet(w.b.id as never, 20000, 'test top-up', s))
    const none = await checkout(w.b, w.listingId, { useWallet: 10599 }).expect(400)
    expect(none.body.code).toBe('nothing_to_pay')
    await api().post('/orders').set(w.b.auth).send({ listingId: w.listingId, payMethod: 'wallet', useWallet: 10599 }).expect(201)
  })

  it('takes the extra-listing deposit through checkout', async () => {
    const s = await seller()
    for (let i = 0; i < 3; i++) await api().post('/listings').set(s.auth).send(listingInput({ title: `Free listing ${i}` })).expect(201)
    const direct = await api().post('/listings').set(s.auth).send(listingInput({ title: 'Fourth' })).expect(402)
    expect(direct.body.code).toBe('checkout_required')

    const c = await api().post('/payments/checkout').set(s.auth).send({ purpose: 'listing_deposit', listing: listingInput({ title: 'Fourth' }) }).expect(201)
    expect(c.body.amount).toBe(19)
    await api().post(`/payments/${c.body.id}/confirm`).set(s.auth).send(proof(c.body.checkout.orderId, 'pay_dep')).expect(200)
    const l = await Listing.findById(c.body.resultId)
    expect(l).toMatchObject({ title: 'Fourth', extraDeposit: 19, depositPaymentRef: 'pay_dep', status: 'pending_review' })
  })

  it('records refund and payout outcomes from webhooks', async () => {
    const w = await world()
    const c = await checkout(w.b, w.listingId).expect(201)
    const ok = await api().post(`/payments/${c.body.id}/confirm`).set(w.b.auth).send(proof(c.body.checkout.orderId)).expect(200)
    await Order.updateOne({ _id: ok.body.resultId }, { refunds: [{ amount: 100, to: 'source', ref: 'rfnd_1', reason: 'test' }], payout: { amount: 9500, to: 'bank', ref: 'pout_1' } })
    await webhook({ type: 'refund.processed', id: 'evt_r1', paymentRef: 'pay_mock_1', refundRef: 'rfnd_1' }).expect(200)
    await webhook({ type: 'payout.reversed', id: 'evt_p1', payoutRef: 'pout_1', reason: 'Beneficiary bank offline' }).expect(200)
    const o = await Order.findById(ok.body.resultId).lean()
    expect(o!.refunds[0]!.status).toBe('processed')
    expect(o!.payout).toMatchObject({ status: 'reversed', failure: 'Beneficiary bank offline' })
  })
})

describe('seller payout account', () => {
  it('registers the account with the gateway and keeps only a masked copy and its reference', async () => {
    const s = await seller({ name: 'Ravi Kumar' })
    const r = await api().put('/me/payout-account').set(s.auth).send({ method: 'bank', accountNumber: '123456789012', ifsc: 'sbin0001234' }).expect(200)
    expect(r.body.payout).toEqual({ method: 'bank', masked: '••••9012 (SBIN)' })
    const u = await User.findById(s.id).lean()
    expect(u!.payout).toMatchObject({ method: 'bank', provider: 'mock' })
    expect(u!.payout!.ref).toMatch(/^fa_mock_/)
    expect(JSON.stringify(u)).not.toContain('123456789012')
  })
})
