import { Router } from 'express'
import { z } from 'zod'
import { selfUser } from '../lib/serialize'
import { me, requireAuth } from '../middleware/auth'
import { body } from '../middleware/validate'
import { Donation, Order, PointsEntry, WalletEntry } from '../models'
import { providers } from '../providers'
import { pointsBalance, walletBalance } from '../services/ledger'
import { assertActiveCity } from './cities'
import { myListings } from './listings'
import { orderView } from './orders'
import { myThreads } from './threads'

export const meRouter = Router()
meRouter.use(requireAuth)

meRouter.get('/', async (req, res) => {
  const u = me(req)
  res.json({ ...selfUser(u), walletBalance: await walletBalance(u._id), pointsBalance: await pointsBalance(u._id) })
})

const profileSchema = z.object({
  name: z.string().trim().min(2).max(60).optional(),
  city: z.string().optional(),
  area: z.string().trim().min(2).max(60).optional(),
  address: z.string().trim().min(10).max(300).optional(),
})

meRouter.patch('/', body(profileSchema), async (req, res) => {
  const u = me(req)
  if (req.body.city) await assertActiveCity(req.body.city)
  u.set(req.body)
  await u.save()
  res.json(selfUser(u))
})

/** Starts ID verification. The mock provider verifies at once; a real one would finish via webhook. */
meRouter.post('/kyc', async (req, res) => {
  const u = me(req)
  if (u.kyc?.status !== 'verified') {
    const r = await providers.kyc.start(u.id)
    u.set('kyc', { status: r.status, ref: r.ref, verifiedAt: r.status === 'verified' ? new Date() : undefined })
    await u.save()
  }
  res.json(selfUser(u))
})

const payoutSchema = z.discriminatedUnion('method', [
  z.object({ method: z.literal('upi'), upiId: z.string().regex(/^[\w.-]{2,}@[a-z]{2,}$/i, 'Enter a valid UPI ID') }),
  z.object({ method: z.literal('bank'), accountNumber: z.string().regex(/^\d{9,18}$/), ifsc: z.string().regex(/^[A-Z]{4}0[A-Z\d]{6}$/, 'Enter a valid IFSC') }),
])

/** Only a masked form is kept here; with a live gateway the full details go to its linked-account API. */
meRouter.put('/payout-account', body(payoutSchema), async (req, res) => {
  const u = me(req)
  const input = req.body as z.infer<typeof payoutSchema>
  const masked = input.method === 'upi' ? input.upiId.replace(/^(.{2}).*(@.*)$/, '$1••$2') : `••••${input.accountNumber.slice(-4)} (${input.ifsc.slice(0, 4)})`
  u.set('payout', { method: input.method, masked })
  await u.save()
  res.json(selfUser(u))
})

meRouter.get('/wallet', async (req, res) => {
  const u = me(req)
  const entries = await WalletEntry.find({ userId: u._id }).sort({ createdAt: -1 }).limit(200)
  res.json({ balance: await walletBalance(u._id), entries })
})

meRouter.get('/points', async (req, res) => {
  const u = me(req)
  const entries = await PointsEntry.find({ userId: u._id }).sort({ createdAt: -1 }).limit(200)
  res.json({ balance: await pointsBalance(u._id), entries })
})

meRouter.get('/listings', async (req, res) => {
  res.json(await myListings(me(req)._id))
})

meRouter.get('/orders', async (req, res) => {
  const u = me(req)
  const role = z.enum(['buyer', 'seller', 'all']).default('all').parse(req.query.role)
  const filter = role === 'buyer' ? { buyerId: u._id } : role === 'seller' ? { sellerId: u._id } : { $or: [{ buyerId: u._id }, { sellerId: u._id }] }
  const orders = await Order.find(filter).sort({ createdAt: -1 }).limit(100)
  res.json({ items: await Promise.all(orders.map(orderView)) })
})

meRouter.get('/threads', async (req, res) => {
  res.json(await myThreads(me(req)))
})

meRouter.get('/donations', async (req, res) => {
  res.json({ items: await Donation.find({ donorId: me(req)._id }).sort({ createdAt: -1 }).populate('ngoId', 'name area') })
})

