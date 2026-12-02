// Required env: MONGO_URL. Usage:
//   npm run seed            upsert launch cities (safe on any database)
//   npm run seed -- --demo  also wipe and load demo users, listings, NGOs (never in production)
import mongoose from 'mongoose'
import { env } from '../config/env'
import { connectDb, disconnectDb } from '../db/connect'
import { logger } from '../lib/logger'
import { City, Donation, Listing, Message, Ngo, Order, Otp, PointsEntry, Review, Thread, User, WalletEntry } from '../models'
import { CITIES } from './cities'
import { DEMO_LISTINGS, DEMO_SELLERS } from './demoListings'

export async function seedCities() {
  await City.bulkWrite(CITIES.map((c) => ({ updateOne: { filter: { _id: c._id }, update: { $set: { ...c, active: true } }, upsert: true } })))
  return CITIES.length
}

const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000)

export async function seedDemo() {
  if (env.NODE_ENV === 'production') throw new Error('Refusing to load demo data in production')
  await Promise.all([User, Listing, Thread, Message, Order, WalletEntry, PointsEntry, Review, Ngo, Donation, Otp].map((m) => (m as unknown as typeof User).deleteMany()))

  // Demo phones 90000 0000x. With DEMO_OTP=123456 any of them can sign in.
  const [buyer, ravi, sneha, priya, ops, admin] = await User.create([
    { phone: '919000000001', name: 'Demo Buyer', city: 'bengaluru', area: 'HSR Layout', address: 'Flat 302, 27th Main, HSR Layout Sector 2, Bengaluru 560102' },
    { phone: '919000000002', name: 'Ravi K.', city: 'bengaluru', area: 'Koramangala', kyc: { status: 'verified' }, payout: { method: 'upi', masked: 'ra••@okicici' }, rating: 4.8, ratingCount: 23, salesCount: 19, replyMins: 12 },
    { phone: '919000000003', name: 'Sneha P.', city: 'mumbai', area: 'Andheri', kyc: { status: 'verified' }, payout: { method: 'upi', masked: 'sn••@okhdfc' }, rating: 4.9, ratingCount: 11, salesCount: 9, replyMins: 8 },
    { phone: '919000000004', name: 'Priya R.', city: 'patna', area: 'Boring Road', kyc: { status: 'verified' }, payout: { method: 'bank', masked: '••••4821 (SBIN)' }, rating: 4.7, ratingCount: 6, salesCount: 5, replyMins: 20 },
    { phone: '919000000005', name: 'Ops Bengaluru (demo)', city: 'bengaluru', area: 'Koramangala', roles: ['user', 'ops'], opsCities: ['bengaluru'] },
    { phone: '919000000006', name: 'Admin (demo)', city: 'bengaluru', area: 'Koramangala', roles: ['user', 'admin'] },
  ])

  await Listing.create([
    { sellerId: ravi!._id, city: 'bengaluru', area: 'Koramangala', pincode: '560034', title: 'iPhone 13, 128 GB, Midnight', category: 'phones', price: 31500, condition: 'like_new', description: 'Used with a case and screen guard from day one. Box and bill included.', details: { Brand: 'Apple', Model: 'iPhone 13', Storage: '128 GB', 'Battery health': '88%' }, billAvailable: true, status: 'live', views: 412, boostedUntil: new Date(Date.now() + 48 * 3_600_000), createdAt: hoursAgo(5) },
    { sellerId: ravi!._id, city: 'bengaluru', area: 'Koramangala', pincode: '560034', title: 'Sheesham study table with drawer', category: 'furniture', price: 6500, condition: 'good', description: 'Solid wood, 4 x 2 ft. Small water mark on the top.', details: { Material: 'Sheesham wood', Size: '4 x 2 ft' }, status: 'live', views: 130, createdAt: hoursAgo(50) },
    { sellerId: sneha!._id, city: 'mumbai', area: 'Andheri', pincode: '400053', title: 'PlayStation 5 disc edition + 2 controllers', category: 'gaming', price: 36000, condition: 'good', description: 'Moving abroad. Two DualSense controllers and the original box.', details: { Brand: 'Sony', Model: 'PS5 Disc', Controllers: '2' }, billAvailable: true, status: 'live', views: 610, createdAt: hoursAgo(9) },
    { sellerId: priya!._id, city: 'patna', area: 'Boring Road', pincode: '800001', title: 'Hero Sprint 26T cycle, 21 gears', category: 'cycles', price: 5200, condition: 'good', description: 'Serviced last month. New brake pads.', details: { Brand: 'Hero', Size: '26T', Gears: '21' }, status: 'live', sellerCoversFee: true, views: 88, createdAt: hoursAgo(14) },
    { sellerId: priya!._id, city: 'patna', area: 'Boring Road', pincode: '800001', title: 'BPSC prelims book set (12 books)', category: 'books', price: 1800, condition: 'good', description: 'Latest edition, some highlighting.', details: { Exam: 'BPSC', Books: '12' }, status: 'pending_review', createdAt: hoursAgo(2) },
  ])

  await Ngo.create([
    { name: 'Namma Seva Trust (demo)', city: 'bengaluru', area: 'Koramangala', accepts: ['books', 'furniture', 'appliances', 'other'], verified: true },
    { name: 'Open Shelf Library (demo)', city: 'mumbai', area: 'Dadar', accepts: ['books', 'laptops', 'phones'], verified: true },
    { name: 'Gyan Daan Kendra (demo)', city: 'patna', area: 'Kankarbagh', accepts: ['books', 'cycles', 'other'], verified: true },
  ])

  await WalletEntry.create({ userId: buyer!._id, amount: 99, reason: 'Delivery fee refunded: late delivery (demo)' })
  await PointsEntry.create({ userId: buyer!._id, points: 500, reason: 'Welcome demo points', expiresAt: new Date(Date.now() + 180 * 86_400_000) })

  // More verified sellers (one or two per metro) and 50 live listings, so browse pages look lived-in.
  const known = { ravi: ravi!, sneha: sneha!, priya: priya! } as Record<string, typeof ravi>
  const extra = DEMO_SELLERS.filter((d) => !known[d.key])
  const created = await User.create(
    extra.map((d, i) => ({
      phone: d.phone, name: d.name, city: d.city, area: d.area, kyc: { status: 'verified' as const }, payout: { method: 'upi' as const, masked: `${d.key.slice(0, 2)}••@okaxis` },
      rating: 4.5 + ((i * 7) % 5) / 10, ratingCount: 3 + ((i * 11) % 20), salesCount: 2 + ((i * 5) % 15), replyMins: 5 + ((i * 13) % 40),
    })),
  )
  extra.forEach((d, i) => (known[d.key] = created[i]!))
  const where = Object.fromEntries(DEMO_SELLERS.map((d) => [d.key, d]))
  await Listing.create(
    DEMO_LISTINGS.map((l, i) => {
      const s = where[l.seller]!
      return {
        sellerId: known[l.seller]!._id, city: s.city, area: s.area, pincode: s.pincode, title: l.title, category: l.category, price: l.price, condition: l.condition,
        description: l.description, details: l.details, billAvailable: !!l.bill, sellerCoversFee: !!l.coverFee, status: 'live' as const,
        // Spread over the last ~10 days with varied views, so "newest" and "relevance" sorts both look natural.
        views: 20 + ((i * 37) % 480), createdAt: hoursAgo(1 + ((i * 17) % 240)),
        boostedUntil: l.boosted ? new Date(Date.now() + 72 * 3_600_000) : undefined,
      }
    }),
  )
  return { users: 6 + extra.length, listings: 5 + DEMO_LISTINGS.length, admin: admin!.phone, ops: ops!.phone }
}

async function main() {
  await connectDb(env.MONGO_URL)
  await Promise.all(mongoose.modelNames().map((n) => mongoose.model(n).syncIndexes()))
  logger.info({ cities: await seedCities() }, 'cities upserted')
  if (process.argv.includes('--demo')) logger.info(await seedDemo(), 'demo data loaded')
  await disconnectDb()
}

// Run only when executed directly (tests import seedCities/seedDemo).
if (process.argv[1]?.includes('seed')) {
  main().catch((err) => {
    logger.fatal({ err }, 'seed failed')
    process.exit(1)
  })
}
