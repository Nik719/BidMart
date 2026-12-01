import { describe, expect, it } from 'vitest'
import { normalizeIndianMobile } from '../src/lib/phone'
import { api, login, useDb } from './helpers'

useDb()

describe('phone numbers', () => {
  it('normalises Indian mobile formats', () => {
    expect(normalizeIndianMobile('98765 43210')).toBe('919876543210')
    expect(normalizeIndianMobile('+91-98765-43210')).toBe('919876543210')
    expect(normalizeIndianMobile('09876543210')).toBe('919876543210')
    expect(normalizeIndianMobile('12345 67890')).toBeNull()
  })
})

describe('OTP login', () => {
  it('creates the account on first login and returns a token', async () => {
    await api().post('/auth/otp').send({ phone: '9811111111' }).expect(202)
    const res = await api().post('/auth/verify').send({ phone: '+91 98111 11111', code: '123456' }).expect(200)
    expect(res.body.isNew).toBe(true)
    const meRes = await api().get('/me').set({ Authorization: `Bearer ${res.body.token}` }).expect(200)
    expect(meRes.body.phone).toBe('919811111111')
  })

  it('rejects a wrong code, then locks after 5 tries', async () => {
    await api().post('/auth/otp').send({ phone: '9822222222' }).expect(202)
    for (let i = 0; i < 5; i++) await api().post('/auth/verify').send({ phone: '9822222222', code: '000000' }).expect(400)
    const res = await api().post('/auth/verify').send({ phone: '9822222222', code: '123456' }).expect(429)
    expect(res.body.code).toBe('otp_locked')
  })

  it('makes you wait 30 seconds before resending', async () => {
    await api().post('/auth/otp').send({ phone: '9833333333' }).expect(202)
    const res = await api().post('/auth/otp').send({ phone: '9833333333' }).expect(429)
    expect(res.body.code).toBe('otp_too_soon')
  })

  it('rejects requests without a valid token', async () => {
    await api().get('/me').expect(401)
    await api().get('/me').set({ Authorization: 'Bearer nope' }).expect(401)
  })

  it('lets a user set their city only to an active launch city', async () => {
    const u = await login()
    await api().patch('/me').set(u.auth).send({ city: 'patna', area: 'Boring Road' }).expect(200)
    await api().patch('/me').set(u.auth).send({ city: 'atlantis' }).expect(404)
    const cities = await api().get('/cities').expect(200)
    expect(cities.body.items.map((c: { id: string }) => c.id)).toContain('patna')
  })
})
