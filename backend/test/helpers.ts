import mongoose from 'mongoose'
import request from 'supertest'
import { afterAll, beforeAll } from 'vitest'
import { createApp } from '../src/app'
import { connectDb, disconnectDb } from '../src/db/connect'
import { User } from '../src/models'
import { seedCities } from '../src/seed/seed'

export const app = createApp()
export const api = () => request(app)

let phoneSeq = 0

export function useDb() {
  beforeAll(async () => {
    await connectDb(process.env.MONGO_URL!)
    await mongoose.connection.dropDatabase()
    // Indexes must exist before the first transaction touches a collection (unique thread per buyer, text search).
    await Promise.all(mongoose.modelNames().map((n) => mongoose.model(n).syncIndexes()))
    await seedCities()
  })
  afterAll(async () => {
    await disconnectDb()
  })
}

export interface TestUser {
  id: string
  token: string
  auth: { Authorization: string }
}

/** Signs a new user in through the real OTP flow, then applies profile fields directly. */
export async function login(fields: Record<string, unknown> = {}): Promise<TestUser> {
  const phone = `98${String(++phoneSeq + Math.floor(Math.random() * 1000) * 100).padStart(8, '0')}`
  await api().post('/auth/otp').send({ phone }).expect(202)
  const res = await api().post('/auth/verify').send({ phone, code: '123456' }).expect(200)
  const id = res.body.user.id as string
  await User.updateOne({ _id: id }, { city: 'bengaluru', area: 'Koramangala', address: 'Flat 1, 1st Main, Koramangala, Bengaluru 560034', ...fields })
  return { id, token: res.body.token, auth: { Authorization: `Bearer ${res.body.token}` } }
}

export const seller = (fields: Record<string, unknown> = {}) => login({ kyc: { status: 'verified' }, ...fields })
export const ops = (cities = ['bengaluru']) => login({ roles: ['user', 'ops'], opsCities: cities })

export const listingInput = (over: Record<string, unknown> = {}) => ({
  title: 'iPhone 13, 128 GB',
  category: 'phones',
  price: 30000,
  condition: 'good',
  area: 'Koramangala',
  pincode: '560034',
  description: 'Clean, with box.',
  details: { Brand: 'Apple' },
  ...over,
})

/** Creates a listing as `s` and approves it as `o`. Returns the listing id. */
export async function liveListing(s: TestUser, o: TestUser, over: Record<string, unknown> = {}) {
  const res = await api().post('/listings').set(s.auth).send(listingInput(over)).expect(201)
  await api().patch(`/admin/listings/${res.body.id}`).set(o.auth).send({ approve: true }).expect(200)
  return res.body.id as string
}

export const balance = async (u: TestUser) => (await api().get('/me').set(u.auth).expect(200)).body as { walletBalance: number; pointsBalance: number }
