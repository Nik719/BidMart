import { RULES } from '@bidmart/shared/rules'
import { Router } from 'express'
import { z } from 'zod'
import { withTxn } from '../db/txn'
import { badRequest, conflict, notFound } from '../lib/errors'
import { canOperateIn, me, requireAuth } from '../middleware/auth'
import { body } from '../middleware/validate'
import { CATEGORIES, DONATION_STATUSES, Donation, Ngo } from '../models'
import { earnPoints } from '../services/ledger'

export const ngosRouter = Router()

ngosRouter.get('/', async (req, res) => {
  const city = z.string().min(2).parse(req.query.city)
  res.json({ items: await Ngo.find({ city, verified: true }).sort({ name: 1 }) })
})

export const donationsRouter = Router()

donationsRouter.post('/', requireAuth, body(z.object({ title: z.string().trim().min(3).max(100), category: z.enum(CATEGORIES), ngoId: z.string().regex(/^[a-f\d]{24}$/) })), async (req, res) => {
  const ngo = await Ngo.findOne({ _id: req.body.ngoId, verified: true })
  if (!ngo) throw notFound('NGO')
  if (!ngo.accepts.includes(req.body.category)) throw badRequest(`${ngo.name} does not accept ${req.body.category}`, 'ngo_category')
  const d = await Donation.create({ ...req.body, donorId: me(req)._id, city: ngo.city })
  res.status(201).json(d)
})

/** Ops moves a donation one step: listed -> assigned -> collected -> confirmed (confirmed = NGO confirmed receipt, earns points). */
export const adminDonationsRouter = Router()

adminDonationsRouter.post('/:id/advance', requireAuth, async (req, res) => {
  const u = me(req)
  const d = await withTxn(async (session) => {
    const d = await Donation.findById(req.params.id).session(session)
    if (!d || !canOperateIn(u, d.city)) throw notFound('Donation')
    const i = DONATION_STATUSES.indexOf(d.status)
    if (i === DONATION_STATUSES.length - 1) throw conflict('Donation already confirmed', 'done')
    d.status = DONATION_STATUSES[i + 1]!
    await d.save({ session })
    if (d.status === 'confirmed') await earnPoints(d.donorId, RULES.points.perDonation, 'Donation confirmed by NGO', session)
    return d
  })
  res.json(d)
})
