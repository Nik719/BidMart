import { Router } from 'express'
import { z } from 'zod'
import { webUrl } from '../config/env'
import { badRequest } from '../lib/errors'
import { selfUser } from '../lib/serialize'
import { me, requireAuth } from '../middleware/auth'
import { body } from '../middleware/validate'
import { Donation, Order, PointsEntry, WalletEntry } from '../models'
import type { UserDoc } from '../models'
import { providers } from '../providers'
import type { KycResult } from '../providers/types'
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

/**
 * Starts ID verification. The mock verifies at once. With Cashfree the response carries `kycRedirectUrl`:
 * the web app sends the seller to DigiLocker, which returns them to /sell?kyc=return, and the web app
 * then calls POST /me/kyc/refresh.
 */
meRouter.post('/kyc', async (req, res) => {
  const u = me(req)
  if (u.kyc?.status === 'verified') return void res.json(selfUser(u))
  const r = await providers.kyc.start({ id: u.id, phone: u.phone }, `${webUrl}/sell?kyc=return`)
  applyKyc(u, r)
  await u.save()
  res.json({ ...selfUser(u), kycRedirectUrl: r.redirectUrl })
})

/** Fetches the result of a started check (after the DigiLocker redirect, or when the page is reopened). */
meRouter.post('/kyc/refresh', async (req, res) => {
  const u = me(req)
  if (u.kyc?.status === 'pending' && u.kyc.ref) {
    applyKyc(u, await providers.kyc.check(u.kyc.ref))
    await u.save()
  }
  res.json(selfUser(u))
})

function applyKyc(u: UserDoc, r: KycResult) {
  u.set('kyc', {
    status: r.status,
    provider: providers.kyc.name,
    ref: r.ref,
    verifiedAt: r.status === 'verified' ? new Date() : undefined,
    name: r.name,
    docLast4: r.docLast4,
    reason: r.reason,
  })
}

const payoutSchema = z.discriminatedUnion('method', [
  z.object({ method: z.literal('upi'), upiId: z.string().trim().regex(/^[\w.-]{2,}@[a-z]{2,}$/i, 'Enter a valid UPI ID') }),
  z.object({
    method: z.literal('bank'),
    accountNumber: z.string().regex(/^\d{9,18}$/),
    ifsc: z.string().toUpperCase().regex(/^[A-Z]{4}0[A-Z\d]{6}$/, 'Enter a valid IFSC'),
    holderName: z.string().trim().min(2).max(100).optional(),
  }),
])

/**
 * Registers the account with the payments provider (RazorpayX fund account) and keeps only its reference
 * and a masked form here. The full account number never reaches our database.
 */
meRouter.put('/payout-account', body(payoutSchema), async (req, res) => {
  const u = me(req)
  const input = req.body as z.infer<typeof payoutSchema>
  const holderName = input.method === 'bank' ? (input.holderName ?? u.kyc?.name ?? u.name) : ''
  if (input.method === 'bank' && !holderName) throw badRequest('Enter the account holder name', 'holder_name_required')
  const details = input.method === 'upi' ? input : { ...input, holderName }
  const { ref } = await providers.payments.registerPayoutAccount({ id: u.id, name: u.kyc?.name ?? u.name, phone: u.phone }, details)
  const masked = input.method === 'upi' ? input.upiId.replace(/^(.{2}).*(@.*)$/, '$1••$2') : `••••${input.accountNumber.slice(-4)} (${input.ifsc.slice(0, 4)})`
  u.set('payout', { method: input.method, masked, ref, provider: providers.payments.name })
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

