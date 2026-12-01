import { describe, expect, it } from 'vitest'
import { api, liveListing, login, ops, seller, useDb } from './helpers'

useDb()

describe('chat and offers', () => {
  it('masks contact details, negotiates, and checks out at the agreed price', async () => {
    const s = await seller()
    const o = await ops()
    const b = await login()
    const listingId = await liveListing(s, o, { price: 30000 })

    const t = await api().post('/threads').set(b.auth).send({ listingId }).expect(201)
    const again = await api().post('/threads').set(b.auth).send({ listingId }).expect(201)
    expect(again.body.id).toBe(t.body.id) // one thread per buyer per listing

    const msg = await api().post(`/threads/${t.body.id}/messages`).set(b.auth).send({ text: 'WhatsApp me on 9876543210' }).expect(201)
    expect(msg.body.masked).toBe(true)
    expect(msg.body.message.text).not.toMatch(/9876543210/)

    await api().post(`/threads/${t.body.id}/offers`).set(b.auth).send({ amount: 40000 }).expect(400) // above asking
    const offer = await api().post(`/threads/${t.body.id}/offers`).set(b.auth).send({ amount: 25000 }).expect(201)
    await api().patch(`/offers/${offer.body.id}`).set(b.auth).send({ action: 'accept' }).expect(403) // own offer
    const counter = await api().patch(`/offers/${offer.body.id}`).set(s.auth).send({ action: 'counter', amount: 28000 }).expect(200)
    const counterId = counter.body.messages[1].id
    await api().patch(`/offers/${offer.body.id}`).set(s.auth).send({ action: 'accept' }).expect(409) // already answered
    await api().patch(`/offers/${counterId}`).set(b.auth).send({ action: 'accept' }).expect(200)

    const view = await api().get(`/threads/${t.body.id}`).set(b.auth).expect(200)
    expect(view.body.agreedPrice).toBe(28000)
    expect(view.body.messages.at(-1).kind).toBe('system')

    const outsider = await login()
    await api().get(`/threads/${t.body.id}`).set(outsider.auth).expect(404)

    const order = await api().post('/orders').set(b.auth).send({ listingId, payMethod: 'upi' }).expect(201)
    expect(order.body.price).toBe(28000)
    expect(order.body.protectionFee).toBe(999) // 5% of 28,000 = 1,400, capped at ₹999

    const mine = await api().get('/me/listings').set(s.auth).expect(200)
    expect(mine.body.items[0].status).toBe('reserved')
  })

  it('shows pending offers on My listings', async () => {
    const s = await seller()
    const o = await ops()
    const listingId = await liveListing(s, o)
    for (const amount of [20000, 21000]) {
      const b = await login()
      const t = await api().post('/threads').set(b.auth).send({ listingId }).expect(201)
      await api().post(`/threads/${t.body.id}/offers`).set(b.auth).send({ amount }).expect(201)
    }
    const mine = await api().get('/me/listings').set(s.auth).expect(200)
    expect(mine.body.items[0].newOffers).toBe(2)
  })
})
