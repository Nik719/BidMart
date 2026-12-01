import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { LISTINGS, ME, NGOS, QC_CHECKLIST, REVIEWS, THREADS, USERS } from '../data/mock'
import type { Category, ChatMessage, Donation, Listing, Ngo, Order, OrderStatus, PointsEntry, QcCheck, Review, Thread, User, WalletEntry } from '../types'
import { RULES, addMonths, cancellationFee, maskContacts, pointsToRupees, protectionFee, uid } from '../lib/rules'

// Front-end prototype store. Every action maps to a future REST endpoint (see README → "API plan").

interface State {
  userId: string
  loggedIn: boolean
  users: User[]
  listings: Listing[]
  threads: Thread[]
  orders: Order[]
  reviews: Review[]
  wallet: Record<string, WalletEntry[]>
  points: Record<string, PointsEntry[]>
  donations: Donation[]
  ngos: Ngo[]
}

const KEY = 'bidmart.v2.blr.demo'
const iso = () => new Date().toISOString()
const expiry = () => addMonths(new Date(), RULES.points.expiryMonths).toISOString()

function seed(): State {
  const past = (d: number) => new Date(Date.now() - d * 86400_000).toISOString()
  const earn = (id: string, points: number, reason: string, d: number): PointsEntry => ({
    id, points, reason, at: past(d), expiresAt: addMonths(new Date(past(d)), RULES.points.expiryMonths).toISOString(),
  })
  return {
    userId: ME,
    loggedIn: false,
    users: USERS,
    listings: LISTINGS,
    threads: THREADS,
    orders: [],
    reviews: REVIEWS,
    wallet: { [ME]: [{ id: 'w_seed', amount: 99, reason: 'Delivery fee refunded: late delivery (demo)', at: past(4) }] },
    points: {
      [ME]: [
        earn('p_s1', 100, 'Donation confirmed by NGO', 40),
        earn('p_s2', 100, 'Donation confirmed by NGO', 25),
        earn('p_s3', 50, 'Sale completed (buyer)', 15),
        earn('p_s4', 20, 'Review posted', 10),
        earn('p_s5', 250, 'Welcome demo points', 1),
      ],
      u_ravi: [earn('p_r1', 450, 'Sales completed', 5)],
    },
    donations: [],
    ngos: NGOS,
  }
}

/** The guarantee window ends 3 days after delivery: pay the seller (a scheduled job on the backend later). */
function settleDue(s: State): State {
  return s.orders
    .filter((o) => o.status === 'delivered' && o.deliveredAt && Date.now() - new Date(o.deliveredAt).getTime() > RULES.guaranteeDays * 86400_000)
    .reduce((acc, o) => completeOrder(acc, o.id), s)
}

function load(): State {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return settleDue({ ...seed(), ...JSON.parse(raw) })
  } catch {
    /* storage unavailable: fall back to seed */
  }
  return seed()
}

export interface CheckoutInput {
  price: number
  usePoints: number
  useWallet: number
  payMethod: string
  address: string
}

export interface Api {
  state: State
  me: User
  pointsBalance: (userId?: string) => number
  walletBalance: (userId?: string) => number
  user: (id: string) => User | undefined
  listing: (id: string) => Listing | undefined
  agreedPrice: (listingId: string) => number | undefined
  login: () => void
  logout: () => void
  switchUser: (id: string) => void
  resetDemo: () => void
  // chat and offers
  startThread: (listingId: string) => string
  sendMessage: (threadId: string, text: string) => { masked: boolean }
  makeOffer: (threadId: string, amount: number) => void
  respondOffer: (threadId: string, messageId: string, reply: 'accepted' | 'declined' | number) => void
  // managed orders
  placeOrder: (listingId: string, input: CheckoutInput) => string
  schedulePickup: (orderId: string, slot: string) => void
  markPickedUp: (orderId: string) => void
  submitQc: (orderId: string, checks: QcCheck[]) => void
  markOutForDelivery: (orderId: string) => void
  markDelivered: (orderId: string) => void
  confirmReceived: (orderId: string) => void
  requestReturn: (orderId: string, reason: string) => void
  markReturnPickedUp: (orderId: string) => void
  refundReturn: (orderId: string) => void
  cancelOrder: (orderId: string) => void
  addReview: (orderId: string, stars: number, match: Review['match'], text: string) => void
  // selling
  createListing: (data: Omit<Listing, 'id' | 'sellerId' | 'status' | 'createdAt' | 'views'>) => string
  listingsThisMonth: (userId?: string) => number
  boostListing: (listingId: string) => boolean
  moderateListing: (listingId: string, approve: boolean) => void
  // account
  donate: (title: string, category: Category, ngoId: string) => void
  advanceDonation: (id: string) => void
  addBank: () => void
  verifyKyc: () => void
  setAddress: (address: string) => void
}

const Ctx = createContext<Api | null>(null)

// ---------- pure state helpers ----------
const addPoints = (s: State, userId: string, points: number, reason: string): State => ({
  ...s,
  points: { ...s.points, [userId]: [...(s.points[userId] ?? []), { id: uid('p'), points, reason, at: iso(), expiresAt: points > 0 ? expiry() : undefined }] },
})
const addWallet = (s: State, userId: string, amount: number, reason: string): State =>
  amount === 0 ? s : { ...s, wallet: { ...s.wallet, [userId]: [...(s.wallet[userId] ?? []), { id: uid('w'), amount, reason, at: iso() }] } }
const patchListing = (s: State, id: string, patch: Partial<Listing>): State => ({ ...s, listings: s.listings.map((l) => (l.id === id ? { ...l, ...patch } : l)) })
const moveOrder = (s: State, id: string, status: OrderStatus, patch: Partial<Order> = {}, note?: string): State => ({
  ...s,
  orders: s.orders.map((o) => (o.id === id ? { ...o, ...patch, status, events: [...o.events, { status, at: iso(), note }] } : o)),
})
const systemMsg = (s: State, listingId: string, buyerId: string, text: string): State => {
  const t = s.threads.find((x) => x.listingId === listingId && x.buyerId === buyerId)
  if (!t) return s
  const msg: ChatMessage = { id: uid('m'), from: 'system', text, at: iso(), kind: 'system' }
  return { ...s, threads: s.threads.map((x) => (x.id === t.id ? { ...x, messages: [...x.messages, msg] } : x)) }
}
/** Refund what the buyer paid. Demo: everything goes to the BidMart wallet so it is visible; the real app refunds to the original method. */
const refundBuyer = (s: State, o: Order, reason: string, keepFee = 0): State => {
  const paid = o.price + o.protectionFee + o.deliveryFee - pointsToRupees(o.pointsUsed)
  let n = addWallet(s, o.buyerId, paid - keepFee, reason)
  if (o.pointsUsed) n = addPoints(n, o.buyerId, o.pointsUsed, 'Points returned: order refunded')
  return n
}
const completeOrder = (s: State, id: string): State => {
  const o = s.orders.find((x) => x.id === id)
  if (!o || o.status === 'completed') return s
  let n = moveOrder(s, id, 'completed', {}, `₹${o.price.toLocaleString('en-IN')} paid out to the seller`)
  n = patchListing(n, o.listingId, { status: 'sold' })
  n = addPoints(n, o.buyerId, RULES.points.perSaleEachSide, 'Sale completed (buyer)')
  n = addPoints(n, o.sellerId, RULES.points.perSaleEachSide, 'Sale completed (seller)')
  const l = n.listings.find((x) => x.id === o.listingId)
  if (l?.extraDeposit) n = addWallet(n, o.sellerId, l.extraDeposit, 'Extra-listing deposit refunded: item sold')
  return { ...n, users: n.users.map((u) => (u.id === o.sellerId ? { ...u, salesCount: u.salesCount + 1 } : u)) }
}

export function AppStoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>(load)

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(state))
    } catch {
      /* ignore quota or private-mode errors */
    }
  }, [state])

  const api = useMemo<Api>(() => {
    const pointsBalance = (userId = state.userId) =>
      (state.points[userId] ?? []).reduce((sum, p) => (p.points < 0 || !p.expiresAt || new Date(p.expiresAt) > new Date() ? sum + p.points : sum), 0)
    const walletBalance = (userId = state.userId) => (state.wallet[userId] ?? []).reduce((sum, w) => sum + w.amount, 0)
    const me = state.users.find((u) => u.id === state.userId) ?? state.users[0]

    return {
      state,
      me,
      pointsBalance,
      walletBalance,
      user: (id) => state.users.find((u) => u.id === id),
      listing: (id) => state.listings.find((l) => l.id === id),
      agreedPrice: (listingId) => state.threads.find((t) => t.listingId === listingId && t.buyerId === state.userId)?.agreedPrice,
      login: () => setState((s) => ({ ...s, loggedIn: true })),
      logout: () => setState((s) => ({ ...s, loggedIn: false })),
      switchUser: (id) => setState((s) => ({ ...s, userId: id, loggedIn: true })),
      resetDemo: () => setState({ ...seed(), loggedIn: true }),

      startThread: (listingId) => {
        const l = state.listings.find((x) => x.id === listingId)!
        const existing = state.threads.find((t) => t.listingId === listingId && t.buyerId === state.userId)
        if (existing) return existing.id
        const id = uid('t')
        setState((s) => ({ ...s, threads: [...s.threads, { id, listingId, buyerId: s.userId, sellerId: l.sellerId, messages: [] }] }))
        return id
      },
      sendMessage: (threadId, text) => {
        const res = maskContacts(text)
        setState((s) => ({
          ...s,
          threads: s.threads.map((t) =>
            t.id === threadId ? { ...t, messages: [...t.messages, { id: uid('m'), from: s.userId, text: res.text, at: iso(), kind: 'text', masked: res.masked }] } : t,
          ),
        }))
        return { masked: res.masked }
      },
      makeOffer: (threadId, amount) =>
        setState((s) => ({
          ...s,
          threads: s.threads.map((t) =>
            t.id === threadId ? { ...t, messages: [...t.messages, { id: uid('m'), from: s.userId, text: '', at: iso(), kind: 'offer', offer: { amount, status: 'pending' } }] } : t,
          ),
        })),
      respondOffer: (threadId, messageId, reply) =>
        setState((s) => ({
          ...s,
          threads: s.threads.map((t) => {
            if (t.id !== threadId) return t
            const offerMsg = t.messages.find((m) => m.id === messageId)
            if (!offerMsg?.offer) return t
            const status = typeof reply === 'number' ? 'countered' : reply
            const messages: ChatMessage[] = t.messages.map((m) => (m.id === messageId ? { ...m, offer: { ...m.offer!, status } } : m))
            if (typeof reply === 'number') messages.push({ id: uid('m'), from: s.userId, text: '', at: iso(), kind: 'offer', offer: { amount: reply, status: 'pending' } })
            if (reply === 'accepted')
              messages.push({ id: uid('m'), from: 'system', kind: 'system', at: iso(), text: `Price agreed at ₹${offerMsg.offer.amount.toLocaleString('en-IN')}. The buyer can now check out; BidMart handles pickup, quality check and delivery.` })
            return { ...t, messages, agreedPrice: reply === 'accepted' ? offerMsg.offer.amount : t.agreedPrice }
          }),
        })),

      placeOrder: (listingId, input) => {
        const l = state.listings.find((x) => x.id === listingId)!
        const id = uid('o')
        setState((s) => {
          const order: Order = {
            id, listingId, buyerId: s.userId, sellerId: l.sellerId, price: input.price,
            protectionFee: l.sellerCoversFee ? 0 : protectionFee(input.price), deliveryFee: RULES.deliveryFee, feePaidBySeller: l.sellerCoversFee,
            pointsUsed: input.usePoints, walletUsed: input.useWallet, payMethod: input.payMethod, address: input.address,
            status: 'placed', events: [{ status: 'placed', at: iso(), note: 'Payment held safely by the payment gateway' }], createdAt: iso(),
            qc: (QC_CHECKLIST[l.category] ?? QC_CHECKLIST.other).map((item) => ({ item, pass: true })),
          }
          let n: State = { ...s, orders: [...s.orders, order] }
          n = patchListing(n, listingId, { status: 'reserved' })
          if (input.usePoints) n = addPoints(n, s.userId, -input.usePoints, `Used on protection fee (₹${pointsToRupees(input.usePoints)} off)`)
          if (input.useWallet) n = addWallet(n, s.userId, -input.useWallet, 'Used at checkout')
          return systemMsg(n, listingId, s.userId, 'Order placed. BidMart will pick the item up from the seller, check it and deliver it.')
        })
        return id
      },
      schedulePickup: (orderId, slot) => setState((s) => moveOrder(s, orderId, 'pickup_scheduled', { pickupSlot: slot }, `Pickup: ${slot}`)),
      markPickedUp: (orderId) => setState((s) => moveOrder(s, orderId, 'picked_up', {}, 'Item collected from the seller')),
      submitQc: (orderId, checks) =>
        setState((s) => {
          const o = s.orders.find((x) => x.id === orderId)!
          const passed = checks.every((c) => c.pass)
          if (passed) return moveOrder(s, orderId, 'qc_passed', { qc: checks }, 'All quality checks passed')
          let n = moveOrder(s, orderId, 'qc_failed', { qc: checks }, 'Quality check failed; item returned to the seller')
          n = refundBuyer(n, o, 'Full refund: item failed the quality check')
          return patchListing(n, o.listingId, { status: 'live' })
        }),
      markOutForDelivery: (orderId) => setState((s) => moveOrder(s, orderId, 'out_for_delivery')),
      markDelivered: (orderId) => setState((s) => moveOrder(s, orderId, 'delivered', { deliveredAt: iso() }, `${RULES.guaranteeDays}-day guarantee started`)),
      confirmReceived: (orderId) => setState((s) => completeOrder(s, orderId)),
      requestReturn: (orderId, reason) => setState((s) => moveOrder(s, orderId, 'return_requested', { returnReason: reason }, reason)),
      markReturnPickedUp: (orderId) => setState((s) => moveOrder(s, orderId, 'return_picked_up', {}, 'Return collected from the buyer')),
      refundReturn: (orderId) =>
        setState((s) => {
          const o = s.orders.find((x) => x.id === orderId)!
          let n = moveOrder(s, orderId, 'refunded', {}, 'Return checked and approved')
          n = refundBuyer(n, o, 'Full refund: return approved under the 3-day guarantee')
          return patchListing(n, o.listingId, { status: 'live' })
        }),
      cancelOrder: (orderId) =>
        setState((s) => {
          const o = s.orders.find((x) => x.id === orderId)!
          const afterPickup = ['picked_up', 'qc_passed', 'out_for_delivery'].includes(o.status)
          const fee = afterPickup ? cancellationFee(o.price) : 0
          let n = moveOrder(s, orderId, 'cancelled', { cancellationFee: fee }, fee ? `Cancelled after pickup: ₹${fee} cancellation fee` : 'Cancelled before pickup: full refund')
          n = refundBuyer(n, o, fee ? `Refund after ₹${fee} cancellation fee` : 'Full refund: order cancelled before pickup', fee)
          return patchListing(n, o.listingId, { status: 'live' })
        }),
      addReview: (orderId, stars, match, text) =>
        setState((s) => {
          const o = s.orders.find((x) => x.id === orderId)!
          let n: State = {
            ...s,
            reviews: [...s.reviews, { id: uid('r'), listingId: o.listingId, orderId, buyerId: s.userId, sellerId: o.sellerId, stars, match, text: maskContacts(text).text, at: iso() }],
            orders: s.orders.map((x) => (x.id === orderId ? { ...x, reviewed: true } : x)),
          }
          n = addPoints(n, s.userId, RULES.points.review, 'Review posted')
          return n
        }),

      listingsThisMonth: (userId = state.userId) => {
        const d = new Date()
        return state.listings.filter((l) => {
          const c = new Date(l.createdAt)
          return l.sellerId === userId && c.getMonth() === d.getMonth() && c.getFullYear() === d.getFullYear()
        }).length
      },
      createListing: (data) => {
        const id = uid('l')
        setState((s) => {
          const first = !s.listings.some((l) => l.sellerId === s.userId)
          let n: State = { ...s, listings: [{ ...data, id, sellerId: s.userId, status: 'pending_review', createdAt: iso(), views: 0 }, ...s.listings] }
          if (first) n = addPoints(n, s.userId, RULES.points.firstVerifiedListing, 'First verified listing')
          return n
        })
        return id
      },
      boostListing: (listingId) => {
        if (pointsBalance() < RULES.points.boostCost) return false
        setState((s) =>
          addPoints(patchListing(s, listingId, { boostedUntil: new Date(Date.now() + RULES.points.boostDays * 86400_000).toISOString() }), s.userId, -RULES.points.boostCost, '7-day boost'),
        )
        return true
      },
      moderateListing: (listingId, approve) => setState((s) => patchListing(s, listingId, { status: approve ? 'live' : 'removed' })),

      donate: (title, category, ngoId) =>
        setState((s) => ({ ...s, donations: [{ id: uid('d'), donorId: s.userId, ngoId, title, category, status: 'listed', createdAt: iso() }, ...s.donations] })),
      advanceDonation: (id) =>
        setState((s) => {
          const d = s.donations.find((x) => x.id === id)!
          const next: Donation['status'] = d.status === 'listed' ? 'assigned' : d.status === 'assigned' ? 'collected' : 'confirmed'
          const n: State = { ...s, donations: s.donations.map((x) => (x.id === id ? { ...x, status: next } : x)) }
          return next === 'confirmed' ? addPoints(n, d.donorId, RULES.points.perDonation, 'Donation confirmed by NGO') : n
        }),
      addBank: () => setState((s) => ({ ...s, users: s.users.map((u) => (u.id === s.userId ? { ...u, bankAdded: true } : u)) })),
      verifyKyc: () => setState((s) => ({ ...s, users: s.users.map((u) => (u.id === s.userId ? { ...u, kycVerified: true } : u)) })),
      setAddress: (address) => setState((s) => ({ ...s, users: s.users.map((u) => (u.id === s.userId ? { ...u, address } : u)) })),
    }
  }, [state])

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>
}

export function useStore(): Api {
  const v = useContext(Ctx)
  if (!v) throw new Error('useStore must be used inside AppStoreProvider')
  return v
}
