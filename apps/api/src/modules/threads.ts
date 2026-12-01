import { maskContacts } from '@bidmart/shared/rules'
import { Router } from 'express'
import type { ClientSession, Types } from 'mongoose'
import { z } from 'zod'
import { withTxn } from '../db/txn'
import { badRequest, conflict, forbidden, notFound } from '../lib/errors'
import { publicUser } from '../lib/serialize'
import { me, requireAuth } from '../middleware/auth'
import { body } from '../middleware/validate'
import { Listing, Message, Thread, User } from '../models'
import type { MessageDoc, ThreadDoc, UserDoc } from '../models'
import { emitToThread, emitToUsers } from '../realtime/socket'

const objectId = z.string().regex(/^[a-f\d]{24}$/, 'Invalid id')

function assertMember(t: ThreadDoc, user: UserDoc) {
  if (!t.buyerId.equals(user._id) && !t.sellerId.equals(user._id)) throw notFound('Thread')
}

async function loadThread(id: string, user: UserDoc, session?: ClientSession) {
  const t = await Thread.findById(id).session(session ?? null)
  if (!t) throw notFound('Thread')
  assertMember(t, user)
  return t
}

async function post(t: ThreadDoc, msg: Partial<MessageDoc>, session?: ClientSession) {
  const [m] = await Message.create([{ ...msg, threadId: t._id }], { session })
  await Thread.updateOne({ _id: t._id }, { lastMessageAt: new Date() }, { session })
  return m!
}

function broadcast(t: ThreadDoc, event: string, payload: unknown) {
  emitToThread(t.id, event, payload)
  emitToUsers([String(t.buyerId), String(t.sellerId)], 'thread:updated', { threadId: t.id })
}

/** Adds a system line to the buyer's chat for this listing, if they have one (order updates). */
export async function systemMessage(listingId: Types.ObjectId, buyerId: Types.ObjectId, text: string, session?: ClientSession) {
  const t = await Thread.findOne({ listingId, buyerId }).session(session ?? null)
  if (t) await post(t, { from: 'system', kind: 'system', text }, session)
}

async function startThread(user: UserDoc, listingId: string) {
  const l = await Listing.findById(listingId)
  if (!l || l.status === 'pending_review' || l.status === 'removed') throw notFound('Listing')
  if (l.sellerId.equals(user._id)) throw badRequest('You cannot chat with yourself about your own listing', 'own_listing')
  // Upsert on the unique (listingId, buyerId) index: two taps on "Chat" give one thread.
  return Thread.findOneAndUpdate(
    { listingId: l._id, buyerId: user._id },
    { $setOnInsert: { sellerId: l.sellerId, city: l.city, lastMessageAt: new Date() } },
    { upsert: true, returnDocument: 'after' },
  )
}

async function makeOffer(user: UserDoc, threadId: string, amount: number) {
  const t = await loadThread(threadId, user)
  const l = await Listing.findById(t.listingId)
  if (!l || l.status !== 'live') throw conflict('This item is no longer available', 'not_live')
  if (amount > l.price) throw badRequest('Offer cannot be above the asking price', 'offer_too_high')
  const m = await withTxn(async (session) => {
    // A new offer replaces any earlier one still waiting for an answer.
    await Message.updateMany({ threadId: t._id, kind: 'offer', 'offer.status': 'pending' }, { 'offer.status': 'countered' }, { session })
    return post(t, { from: user.id, kind: 'offer', offer: { amount, status: 'pending' } }, session)
  })
  broadcast(t, 'message', m)
  return m
}

const respondSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('accept') }),
  z.object({ action: z.literal('decline') }),
  z.object({ action: z.literal('counter'), amount: z.number().int().min(1) }),
])

async function respondOffer(user: UserDoc, offerId: string, input: z.infer<typeof respondSchema>) {
  const { thread, created } = await withTxn(async (session) => {
    const offer = await Message.findOne({ _id: offerId, kind: 'offer' }).session(session)
    if (!offer?.offer) throw notFound('Offer')
    const t = await loadThread(String(offer.threadId), user, session)
    if (offer.from === user.id) throw forbidden('You cannot answer your own offer')
    if (offer.offer.status !== 'pending') throw conflict('This offer was already answered', 'offer_closed')
    const l = await Listing.findById(t.listingId).session(session)
    if (!l || l.status !== 'live') throw conflict('This item is no longer available', 'not_live')

    const status = input.action === 'accept' ? 'accepted' : input.action === 'decline' ? 'declined' : 'countered'
    offer.offer.status = status
    await offer.save({ session })
    const out: MessageDoc[] = [offer]
    if (input.action === 'counter') {
      if (input.amount > l.price) throw badRequest('Counter-offer cannot be above the asking price', 'offer_too_high')
      out.push(await post(t, { from: user.id, kind: 'offer', offer: { amount: input.amount, status: 'pending' } }, session))
    }
    if (input.action === 'accept') {
      t.agreedPrice = offer.offer.amount
      await t.save({ session })
      out.push(
        await post(t, { from: 'system', kind: 'system', text: `Price agreed at ₹${offer.offer.amount.toLocaleString('en-IN')}. The buyer can now check out; BidMart handles pickup, quality check and delivery.` }, session),
      )
    }
    return { thread: t, created: out }
  })
  for (const m of created) broadcast(thread, 'message', m)
  return { thread, messages: created }
}

async function threadView(t: ThreadDoc, withMessages: boolean) {
  const [listing, buyer, seller, messages] = await Promise.all([
    Listing.findById(t.listingId, { title: 1, price: 1, photos: 1, category: 1, status: 1, sellerCoversFee: 1 }),
    User.findById(t.buyerId),
    User.findById(t.sellerId),
    withMessages ? Message.find({ threadId: t._id }).sort({ createdAt: 1 }).limit(500) : Message.find({ threadId: t._id }).sort({ createdAt: -1 }).limit(1),
  ])
  return {
    ...t.toJSON(),
    listing,
    buyer: buyer && publicUser(buyer),
    seller: seller && publicUser(seller),
    ...(withMessages ? { messages } : { lastMessage: messages[0] }),
  }
}

export async function myThreads(user: UserDoc) {
  const threads = await Thread.find({ $or: [{ buyerId: user._id }, { sellerId: user._id }] }).sort({ lastMessageAt: -1 }).limit(100)
  return { items: await Promise.all(threads.map((t) => threadView(t, false))) }
}

// ---------- routes ----------

export const threadsRouter = Router()
threadsRouter.use(requireAuth)

threadsRouter.post('/', body(z.object({ listingId: objectId })), async (req, res) => {
  res.status(201).json(await startThread(me(req), req.body.listingId))
})

threadsRouter.get('/:id', async (req, res) => {
  res.json(await threadView(await loadThread(String(req.params.id), me(req)), true))
})

threadsRouter.post('/:id/messages', body(z.object({ text: z.string().trim().min(1).max(1000) })), async (req, res) => {
  const t = await loadThread(String(req.params.id), me(req))
  const { text, masked } = maskContacts(req.body.text)
  const m = await post(t, { from: me(req).id, kind: 'text', text, masked })
  broadcast(t, 'message', m)
  res.status(201).json({ message: m, masked })
})

threadsRouter.post('/:id/offers', body(z.object({ amount: z.number().int().min(1) })), async (req, res) => {
  res.status(201).json(await makeOffer(me(req), String(req.params.id), req.body.amount))
})

export const offersRouter = Router()
offersRouter.patch('/:id', requireAuth, body(respondSchema), async (req, res) => {
  const { messages } = await respondOffer(me(req), String(req.params.id), req.body)
  res.json({ messages })
})
