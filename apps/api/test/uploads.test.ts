import { describe, expect, it } from 'vitest'
import { api, listingInput, login, seller, useDb } from './helpers'

useDb()

// Smallest valid PNG (1x1, transparent) and a JPEG header: enough for the type sniffing.
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a4ad0000000049454e44ae426082', 'hex')

const upload = (auth: Record<string, string>, data: Buffer, type = 'image/png') => api().post('/uploads/photos').set(auth).set('Content-Type', type).send(data)

describe('photo upload', () => {
  it('stores a photo under the uploader and serves it cross-origin', async () => {
    const u = await login()
    const res = await upload(u.auth, PNG).expect(201)
    expect(res.body.url).toMatch(new RegExp(`^http://api\\.test/uploads/photos/${u.id}/[a-f\\d]{24}\\.png$`))
    const file = await api().get(new URL(res.body.url).pathname).expect(200)
    expect(file.headers['content-type']).toBe('image/png')
    expect(file.headers['cross-origin-resource-policy']).toBe('cross-origin')
  })

  it('needs a login and real image bytes', async () => {
    await api().post('/uploads/photos').set('Content-Type', 'image/png').send(PNG).expect(401)
    const u = await login()
    await upload(u.auth, Buffer.from('<svg onload=alert(1)>'), 'image/png').expect(400)
    await upload(u.auth, PNG, 'text/plain').expect(400)
  })

  it('rejects photos over 5 MB', async () => {
    const u = await login()
    const big = Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024)])
    const res = await upload(u.auth, big).expect(413)
    expect(res.body.code).toBe('too_large')
  })

  it('accepts only the seller’s own uploads on a listing', async () => {
    const s = await seller()
    const other = await login()
    const mine = (await upload(s.auth, PNG).expect(201)).body.url
    const theirs = (await upload(other.auth, PNG).expect(201)).body.url
    await api().post('/listings').set(s.auth).send(listingInput({ photos: [theirs] })).expect(400)
    await api().post('/listings').set(s.auth).send(listingInput({ photos: ['https://example.com/a.jpg'] })).expect(400)
    const res = await api().post('/listings').set(s.auth).send(listingInput({ photos: [mine] })).expect(201)
    expect(res.body.photos).toEqual([mine])
  })
})
