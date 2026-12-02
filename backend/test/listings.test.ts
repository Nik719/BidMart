import { describe, expect, it } from 'vitest'
import { Listing } from '../src/models'
import { api, balance, listingInput, liveListing, login, ops, seller, useDb } from './helpers'

useDb()

describe('selling', () => {
  it('requires ID verification before listing', async () => {
    const u = await login()
    const res = await api().post('/listings').set(u.auth).send(listingInput()).expect(403)
    await api().post('/me/kyc').set(u.auth).expect(200)
    await api().post('/listings').set(u.auth).send(listingInput()).expect(201)
    expect(res.body.message).toMatch(/Verify/)
  })

  it('rejects a pincode from another city and masks contacts in the text', async () => {
    const s = await seller()
    await api().post('/listings').set(s.auth).send(listingInput({ pincode: '800001' })).expect(400)
    const res = await api().post('/listings').set(s.auth).send(listingInput({ description: 'Call 98765 43210 or mail a@b.com' })).expect(201)
    expect(res.body.description).not.toMatch(/98765|a@b\.com/)
    expect(res.body.status).toBe('pending_review')
    expect(res.body.city).toBe('bengaluru')
  })

  it('charges the ₹19 deposit from the 4th listing in a month', async () => {
    const s = await seller()
    for (let i = 0; i < 3; i++) expect((await api().post('/listings').set(s.auth).send(listingInput()).expect(201)).body.extraDeposit).toBeUndefined()
    const fourth = await api().post('/listings').set(s.auth).send(listingInput()).expect(201)
    expect(fourth.body.extraDeposit).toBe(19)
    expect(fourth.body.depositPaymentRef).toMatch(/^pay_mock_/)
  })

  it('awards first-listing points on approval, not on submit', async () => {
    const s = await seller()
    const o = await ops()
    const res = await api().post('/listings').set(s.auth).send(listingInput()).expect(201)
    expect((await balance(s)).pointsBalance).toBe(0)
    await api().patch(`/admin/listings/${res.body.id}`).set(o.auth).send({ approve: true }).expect(200)
    expect((await balance(s)).pointsBalance).toBe(50)
    await liveListing(s, o)
    expect((await balance(s)).pointsBalance).toBe(50) // only the first one
  })
})

describe('multi-city', () => {
  it('scopes ops to their own cities', async () => {
    const patnaSeller = await seller({ city: 'patna', area: 'Boring Road' })
    const blrOps = await ops(['bengaluru'])
    const patnaOps = await ops(['patna'])
    const res = await api().post('/listings').set(patnaSeller.auth).send(listingInput({ area: 'Boring Road', pincode: '800001' })).expect(201)

    const blrQueue = await api().get('/admin/listings').set(blrOps.auth).expect(200)
    expect(blrQueue.body.items.map((l: { id: string }) => l.id)).not.toContain(res.body.id)
    await api().patch(`/admin/listings/${res.body.id}`).set(blrOps.auth).send({ approve: true }).expect(404)

    const patnaQueue = await api().get('/admin/listings?city=patna').set(patnaOps.auth).expect(200)
    expect(patnaQueue.body.items.map((l: { id: string }) => l.id)).toContain(res.body.id)
    await api().patch(`/admin/listings/${res.body.id}`).set(patnaOps.auth).send({ approve: true }).expect(200)
  })

  it('browses one city at a time', async () => {
    const o = await ops(['bengaluru', 'mumbai'])
    const blr = await seller()
    const bom = await seller({ city: 'mumbai', area: 'Andheri' })
    const a = await liveListing(blr, o, { title: 'Bengaluru only camera', category: 'cameras' })
    const b = await liveListing(bom, o, { title: 'Mumbai only camera', category: 'cameras', area: 'Andheri', pincode: '400053' })
    const res = await api().get('/listings?city=mumbai&category=cameras').expect(200)
    const ids = res.body.items.map((l: { id: string }) => l.id)
    expect(ids).toContain(b)
    expect(ids).not.toContain(a)
    await api().get('/listings').expect(400) // anonymous with no city
  })

  it('normal users cannot reach the ops console', async () => {
    const u = await login()
    await api().get('/admin/listings').set(u.auth).expect(403)
  })
})

describe('browse', () => {
  it('lifts at most 3 boosted items to the top and paginates the rest', async () => {
    const o = await ops(['chennai'])
    const s = await seller({ city: 'chennai', area: 'Adyar' })
    const ids: string[] = []
    for (let i = 0; i < 8; i++) ids.push(await liveListing(s, o, { title: `Chennai cycle number ${i}`, category: 'cycles', area: 'Adyar', pincode: '600020' }))
    // Boost the 4 oldest: only 3 may be lifted.
    await Listing.updateMany({ _id: { $in: ids.slice(0, 4) } }, { boostedUntil: new Date(Date.now() + 86_400_000) })

    const p1 = await api().get('/listings?city=chennai&limit=5').expect(200)
    const p2 = await api().get('/listings?city=chennai&limit=5&page=2').expect(200)
    const all = [...p1.body.items, ...p2.body.items].map((l: { id: string }) => l.id)
    expect(new Set(all).size).toBe(8) // no duplicates, nothing lost across pages
    expect(p1.body.items.slice(0, 3).every((l: { boostedUntil?: string }) => l.boostedUntil)).toBe(true)
    expect(p1.body.total).toBe(8)
    expect(p2.body.hasMore).toBe(false)
  })

  it('searches titles', async () => {
    const res = await api().get('/listings?city=chennai&q=cycle').expect(200)
    expect(res.body.total).toBe(8)
  })

  it('boosting costs 400 points', async () => {
    const o = await ops()
    const s = await seller()
    const id = await liveListing(s, o) // +50 first-listing points
    await api().post(`/listings/${id}/boost`).set(s.auth).expect(400)
    const { PointsEntry } = await import('../src/models')
    await PointsEntry.create({ userId: s.id, points: 400, reason: 'test', expiresAt: new Date(Date.now() + 1e9) })
    const res = await api().post(`/listings/${id}/boost`).set(s.auth).expect(200)
    expect(new Date(res.body.boostedUntil).getTime()).toBeGreaterThan(Date.now() + 6 * 86_400_000)
    expect((await balance(s)).pointsBalance).toBe(50)
  })
})
