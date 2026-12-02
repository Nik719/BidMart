import { RULES } from '@bidmart/shared/rules'
import { Router } from 'express'
import type { Request } from 'express'
import { z } from 'zod'
import { withTxn } from '../db/txn'
import { conflict, notFound } from '../lib/errors'
import { selfUser } from '../lib/serialize'
import { canOperateIn, me, opsCityFilter, requireAuth, requireRole } from '../middleware/auth'
import { body, query } from '../middleware/validate'
import { Donation, LISTING_STATUSES, Listing, ORDER_STATUSES, Order, ROLES, User } from '../models'
import type { OrderDoc } from '../models'
import { earnPoints } from '../services/ledger'
import { adminCitiesRouter } from './cities'
import { adminDonationsRouter } from './donations'
import { orderView } from './orders'

export const adminRouter = Router()
adminRouter.use(requireAuth, requireRole('ops', 'admin'))
adminRouter.use('/cities', adminCitiesRouter)
adminRouter.use('/donations', adminDonationsRouter)

/** Ops see only their cities; `?city=` narrows further but can never widen past opsCities. */
function scope(req: Request, city?: string): Record<string, unknown> {
  const base = opsCityFilter(me(req))
  return city ? { $and: [base, { city }] } : base
}

const listQuery = z.object({ city: z.string().optional(), status: z.enum(LISTING_STATUSES).default('pending_review'), page: z.coerce.number().int().min(1).default(1) })
adminRouter.get('/listings', query(listQuery), async (req, res) => {
  const q = res.locals.query as z.infer<typeof listQuery>
  // Oldest first: the review queue is first come, first served.
  const items = await Listing.find({ ...scope(req, q.city), status: q.status }).sort({ createdAt: 1 }).skip((q.page - 1) * 50).limit(50)
  res.json({ items })
})

adminRouter.patch('/listings/:id', body(z.object({ approve: z.boolean(), reason: z.string().max(300).optional() })), async (req, res) => {
  const u = me(req)
  const l = await withTxn(async (session) => {
    const l = await Listing.findById(req.params.id).session(session)
    if (!l || !canOperateIn(u, l.city)) throw notFound('Listing')
    if (l.status !== 'pending_review' && l.status !== 'live') throw conflict(`Cannot moderate a ${l.status} listing`, 'bad_status')
    const firstApproval = req.body.approve && l.status === 'pending_review' && !(await Listing.exists({ sellerId: l.sellerId, _id: { $ne: l._id }, 'moderation.at': { $exists: true }, status: { $in: ['live', 'reserved', 'sold'] } }).session(session))
    l.status = req.body.approve ? 'live' : 'removed'
    l.set('moderation', { by: u._id, at: new Date(), reason: req.body.reason })
    await l.save({ session })
    // Awarded on the seller's first approved listing (not on submit), so rejected spam earns nothing.
    if (firstApproval) await earnPoints(l.sellerId, RULES.points.firstVerifiedListing, 'First verified listing', session)
    return l
  })
  res.json(l)
})

const orderQuery = z.object({ city: z.string().optional(), status: z.enum(ORDER_STATUSES).optional(), page: z.coerce.number().int().min(1).default(1) })
adminRouter.get('/orders', query(orderQuery), async (req, res) => {
  const q = res.locals.query as z.infer<typeof orderQuery>
  const filter = { ...scope(req, q.city), ...(q.status ? { status: q.status } : { status: { $nin: ['completed', 'cancelled', 'refunded', 'qc_failed'] } }) }
  const orders = (await Order.find(filter as object).sort({ createdAt: 1 }).skip((q.page - 1) * 50).limit(50)) as OrderDoc[]
  res.json({ items: await Promise.all(orders.map(orderView)) })
})

adminRouter.get('/donations', async (req, res) => {
  const city = z.string().optional().parse(req.query.city)
  res.json({ items: await Donation.find({ ...scope(req, city), status: { $ne: 'confirmed' } }).sort({ createdAt: 1 }).limit(100).populate('ngoId', 'name area') })
})

/** Admin only: grant ops access for specific cities. */
adminRouter.patch('/users/:id/roles', requireRole('admin'), body(z.object({ roles: z.array(z.enum(ROLES)).min(1), opsCities: z.array(z.string()).default([]) })), async (req, res) => {
  const u = await User.findByIdAndUpdate(req.params.id, { roles: req.body.roles, opsCities: req.body.opsCities }, { returnDocument: 'after' })
  if (!u) throw notFound('User')
  res.json(selfUser(u))
})
