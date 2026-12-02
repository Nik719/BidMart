import { RULES, maskContacts } from '@bidmart/shared/rules'
import { qcChecklist } from '@bidmart/shared/qc'
import { Router } from 'express'
import type { Request } from 'express'
import { Types } from 'mongoose'
import type { SortOrder } from 'mongoose'
import { z } from 'zod'
import { withTxn } from '../db/txn'
import { HttpError, badRequest, conflict, forbidden, notFound } from '../lib/errors'
import { publicUser } from '../lib/serialize'
import { days, startOfMonthIST } from '../lib/time'
import { canOperateIn, me, optionalAuth, requireAuth } from '../middleware/auth'
import { body, query } from '../middleware/validate'
import { CATEGORIES, CONDITIONS, Listing, Message, Thread, User } from '../models'
import type { ListingDoc, UserDoc } from '../models'
import { providers } from '../providers'
import { spendPoints } from '../services/ledger'
import { assertActiveCity } from './cities'
import { photoPrefix } from './uploads'

const BOOSTED_PER_PAGE = 3

// ---------- browse ----------

const browseQuery = z.object({
  city: z.string().optional(),
  q: z.string().trim().max(100).optional(),
  category: z.enum(CATEGORIES).optional(),
  area: z.string().max(60).optional(),
  condition: z.enum(CONDITIONS).optional(),
  minPrice: z.coerce.number().int().min(0).optional(),
  maxPrice: z.coerce.number().int().min(0).optional(),
  freeProtection: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
  sellerId: z.string().regex(/^[a-f\d]{24}$/).optional(),
  exclude: z.string().regex(/^[a-f\d]{24}$/).optional(), // "similar items" leaves out the item being viewed
  sort: z.enum(['relevance', 'newest', 'price_asc', 'price_desc']).default('relevance'),
  page: z.coerce.number().int().min(1).max(500).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
})
type BrowseQuery = z.infer<typeof browseQuery>

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- Mongo filter built field by field
type Filter = Record<string, any>

function browseFilter(q: BrowseQuery, city: string): Filter {
  const f: Filter = { city, status: 'live' }
  if (q.q) f.$text = { $search: q.q }
  if (q.category) f.category = q.category
  if (q.area) f.area = q.area
  if (q.condition) f.condition = q.condition
  if (q.freeProtection) f.sellerCoversFee = true
  if (q.sellerId) f.sellerId = q.sellerId
  if (q.exclude) f._id = { $ne: new Types.ObjectId(q.exclude) }
  if (q.minPrice != null || q.maxPrice != null) f.price = { ...(q.minPrice != null && { $gte: q.minPrice }), ...(q.maxPrice != null && { $lte: q.maxPrice }) }
  return f
}

/**
 * Relevance order = up to 3 boosted items first, then everything else (PRD v2 ranking rule, same as
 * the prototype). Pages are slices of that combined list, so page 2 continues where page 1 stopped.
 */
async function browse(q: BrowseQuery, city: string) {
  const filter = browseFilter(q, city)
  const start = (q.page - 1) * q.limit
  const baseSort: Record<string, SortOrder | { $meta: 'textScore' }> =
    q.sort === 'price_asc' ? { price: 1 } : q.sort === 'price_desc' ? { price: -1 } : q.q && q.sort === 'relevance' ? { score: { $meta: 'textScore' } } : { createdAt: -1 }

  let boosted: ListingDoc[] = []
  if (q.sort === 'relevance') boosted = await Listing.find({ ...filter, boostedUntil: { $gt: new Date() } }).sort({ createdAt: -1 }).limit(BOOSTED_PER_PAGE)

  const rest = { ...filter, ...(boosted.length && { _id: { ...(filter._id as object), $nin: boosted.map((b) => b._id) } }) }
  const restStart = Math.max(0, start - boosted.length)
  const restLimit = q.limit - Math.max(0, boosted.length - start)
  const [items, total] = await Promise.all([
    Listing.find(rest).sort(baseSort).skip(restStart).limit(restLimit),
    Listing.countDocuments(filter),
  ])
  const page = [...boosted.slice(start, start + q.limit), ...items]
  return { items: await withSellers(page), page: q.page, limit: q.limit, total, hasMore: start + page.length < total }
}

/** Adds the seller card fields the list view needs, in one query instead of one per item. */
async function withSellers(listings: ListingDoc[]) {
  const sellers = await User.find({ _id: { $in: [...new Set(listings.map((l) => String(l.sellerId)))] } })
  const byId = new Map(sellers.map((u) => [u.id as string, publicUser(u)]))
  return listings.map((l) => ({ ...l.toJSON(), seller: byId.get(String(l.sellerId)) }))
}

// ---------- create / boost ----------

export const createSchema = z.object({
  title: z.string().trim().min(5).max(100),
  category: z.enum(CATEGORIES),
  price: z.number().int().min(100).max(10_000_000),
  condition: z.enum(CONDITIONS),
  city: z.string().optional(),
  area: z.string().trim().min(2).max(60),
  pincode: z.string().regex(/^\d{6}$/, 'Pincode is 6 digits'),
  description: z.string().trim().max(2000).default(''),
  details: z.record(z.string().max(40), z.string().max(100)).refine((d) => Object.keys(d).length <= 15, 'Too many details').default({}),
  // Uploaded first with POST /uploads/photos; only the seller's own uploads are accepted (checked below).
  photos: z.array(z.url({ protocol: /^https?$/ })).max(6).default([]),
  billAvailable: z.boolean().default(false),
  sellerCoversFee: z.boolean().default(false),
  depositMethod: z.string().default('upi'),
})

export async function listingsThisMonth(sellerId: Types.ObjectId | string) {
  return Listing.countDocuments({ sellerId, createdAt: { $gte: startOfMonthIST() } })
}

export type CreateListingInput = z.infer<typeof createSchema>

/** Checks a new listing and works out whether it needs the extra-listing deposit. */
export async function quoteListing(user: UserDoc, input: CreateListingInput) {
  if (user.kyc?.status !== 'verified') throw forbidden('Verify your ID before listing an item')
  const city = await assertActiveCity(input.city ?? user.city ?? '')
  if (city.pincodePrefixes.length && !city.pincodePrefixes.includes(input.pincode.slice(0, 3))) throw badRequest(`Pincode is not in ${city.name}`, 'pincode_city')
  if (input.photos.some((url) => !providers.storage.owns(url, photoPrefix(user.id)))) throw badRequest('Upload photos through BidMart', 'bad_photo')
  const deposit = (await listingsThisMonth(user._id)) >= RULES.freeListingsPerMonth ? RULES.extraListingDeposit : 0
  return { city, deposit }
}

/** Writes the listing. `id` is fixed up front so a repeated payment confirmation cannot create two. */
export async function commitListing(user: UserDoc, input: CreateListingInput, q: Awaited<ReturnType<typeof quoteListing>>, id: Types.ObjectId, depositPaymentRef?: string) {
  // Contacts stay in the app: phone numbers, emails and links are masked in the text, as in chat.
  const title = maskContacts(input.title).text
  const description = maskContacts(input.description).text
  const { depositMethod: _d, city: _c, ...data } = input
  return Listing.create({ ...data, _id: id, title, description, city: q.city._id, sellerId: user._id, status: 'pending_review', extraDeposit: q.deposit || undefined, depositPaymentRef })
}

async function createListing(req: Request) {
  const user = me(req)
  const input = req.body as CreateListingInput
  const q = await quoteListing(user, input)
  const id = new Types.ObjectId()
  let depositPaymentRef: string | undefined
  if (q.deposit) {
    // With a real gateway the deposit is paid through POST /payments/checkout (purpose listing_deposit).
    if (!providers.payments.charge) throw new HttpError(402, 'Pay the deposit through checkout', 'checkout_required')
    const pay = await providers.payments.charge({ amount: q.deposit, method: input.depositMethod, purpose: 'listing_deposit', reference: String(id) })
    if (pay.status !== 'captured') throw new HttpError(402, 'Deposit payment failed', 'payment_failed')
    depositPaymentRef = pay.ref
  }
  return commitListing(user, input, q, id, depositPaymentRef)
}

async function boostListing(req: Request) {
  const user = me(req)
  return withTxn(async (session) => {
    const l = await Listing.findById(req.params.id).session(session)
    if (!l) throw notFound('Listing')
    if (!l.sellerId.equals(user._id)) throw forbidden('Only the seller can boost a listing')
    if (l.status !== 'live') throw conflict('Only live listings can be boosted', 'not_live')
    await spendPoints(user._id, RULES.points.boostCost, `${RULES.points.boostDays}-day boost`, session)
    // Boosting an already boosted item extends it rather than wasting the remaining days.
    const from = Math.max(Date.now(), l.boostedUntil?.getTime() ?? 0)
    l.boostedUntil = new Date(from + days(RULES.points.boostDays))
    await l.save({ session })
    return l
  })
}

// ---------- routes ----------

export const listingsRouter = Router()

listingsRouter.get('/', optionalAuth, query(browseQuery), async (req, res) => {
  const q = res.locals.query as BrowseQuery
  const city = q.city ?? req.user?.city
  if (!city) throw badRequest('Pick a city', 'city_required')
  res.json(await browse(q, city))
})

listingsRouter.get('/:id', optionalAuth, async (req, res) => {
  const l = await Listing.findById(req.params.id)
  if (!l) throw notFound('Listing')
  const isOwner = !!req.user && l.sellerId.equals(req.user._id)
  // Unapproved or removed items are visible only to their seller and to ops in that city.
  if (['pending_review', 'removed'].includes(l.status) && !isOwner && !(req.user && canOperateIn(req.user, l.city))) throw notFound('Listing')
  if (!isOwner) await Listing.updateOne({ _id: l._id }, { $inc: { views: 1 } })

  const seller = await User.findById(l.sellerId)
  const thread = req.user && !isOwner ? await Thread.findOne({ listingId: l._id, buyerId: req.user._id }) : null
  res.json({ ...l.toJSON(), seller: seller && publicUser(seller), qcChecklist: qcChecklist(l.category), myThreadId: thread?.id, agreedPrice: thread?.agreedPrice })
})

listingsRouter.post('/', requireAuth, body(createSchema), async (req, res) => {
  res.status(201).json(await createListing(req))
})

listingsRouter.post('/:id/boost', requireAuth, async (req, res) => {
  res.json(await boostListing(req))
})

/** Seller takes a listing down. Not allowed while an order holds it. */
listingsRouter.delete('/:id', requireAuth, async (req, res) => {
  const l = await Listing.findOneAndUpdate({ _id: req.params.id, sellerId: me(req)._id, status: { $in: ['pending_review', 'live'] } }, { status: 'removed' }, { returnDocument: 'after' })
  if (!l) throw conflict('Listing not found, not yours, or reserved by an order', 'cannot_remove')
  res.json(l)
})

/** My listings with the number of offers waiting for my answer, for the "My listings" page. */
export async function myListings(sellerId: Types.ObjectId) {
  const listings = await Listing.find({ sellerId }).sort({ createdAt: -1 })
  const threads = await Thread.find({ sellerId, listingId: { $in: listings.map((l) => l._id) } }, { _id: 1, listingId: 1 })
  const pending = await Message.aggregate<{ _id: Types.ObjectId; n: number }>([
    { $match: { threadId: { $in: threads.map((t) => t._id) }, kind: 'offer', 'offer.status': 'pending', from: { $ne: String(sellerId) } } },
    { $group: { _id: '$threadId', n: { $sum: 1 } } },
  ])
  const byThread = new Map(pending.map((p) => [String(p._id), p.n]))
  const byListing = new Map<string, number>()
  for (const t of threads) byListing.set(String(t.listingId), (byListing.get(String(t.listingId)) ?? 0) + (byThread.get(t.id) ?? 0))
  return {
    items: listings.map((l) => ({ ...l.toJSON(), newOffers: byListing.get(l.id) ?? 0 })),
    usedThisMonth: await listingsThisMonth(sellerId),
    freePerMonth: RULES.freeListingsPerMonth,
  }
}
