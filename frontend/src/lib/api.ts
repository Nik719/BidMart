// Typed client for the BidMart API (backend). Every call returns the API's JSON or throws ApiError.
// Base URL: VITE_API_URL, else "/api", which the Vite dev server proxies to http://localhost:4000.
import type { Category, ChatMessage, City, Condition, Donation, Listing, Ngo, Order, OrderStatus, QcCheck, Review, Thread, User } from '../types'

export const API_URL = (import.meta.env.VITE_API_URL ?? '/api').replace(/\/$/, '')

const TOKEN_KEY = 'bidmart.token'

export function getToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY)
  } catch {
    return null
  }
}

export function setToken(token: string | null) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token)
    else localStorage.removeItem(TOKEN_KEY)
  } catch {
    /* private mode: the session lasts until the tab closes */
  }
}

export class ApiError extends Error {
  readonly status: number
  readonly code?: string
  constructor(status: number, message: string, code?: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

/** Called when the API says the token is no longer valid, so the app can sign out. */
let onUnauthorized: (() => void) | undefined
export function setUnauthorizedHandler(fn: () => void) {
  onUnauthorized = fn
}

type Query = Record<string, string | number | boolean | undefined | null>

async function request<T>(method: string, path: string, opts: { body?: unknown; query?: Query; raw?: Blob } = {}): Promise<T> {
  const qs = opts.query
    ? new URLSearchParams(Object.entries(opts.query).filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) => [k, String(v)])).toString()
    : ''
  const headers: Record<string, string> = {}
  const token = getToken()
  if (token) headers.Authorization = `Bearer ${token}`
  let body: BodyInit | undefined
  if (opts.raw) {
    headers['Content-Type'] = opts.raw.type
    body = opts.raw
  } else if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json'
    body = JSON.stringify(opts.body)
  }

  let res: Response
  try {
    res = await fetch(`${API_URL}${path}${qs ? `?${qs}` : ''}`, { method, headers, body })
  } catch {
    throw new ApiError(0, 'You seem to be offline. Check your connection and try again.', 'network')
  }
  const data = res.status === 204 ? undefined : await res.json().catch(() => undefined)
  if (!res.ok) {
    if (res.status === 401 && token) onUnauthorized?.()
    throw new ApiError(res.status, (data as { message?: string })?.message ?? 'Something went wrong. Please try again.', (data as { code?: string })?.code)
  }
  return data as T
}

const get = <T>(path: string, query?: Query) => request<T>('GET', path, { query })
const post = <T>(path: string, body?: unknown) => request<T>('POST', path, { body: body ?? {} })
const patch = <T>(path: string, body: unknown) => request<T>('PATCH', path, { body })
const put = <T>(path: string, body: unknown) => request<T>('PUT', path, { body })
const del = <T>(path: string) => request<T>('DELETE', path)

// ---------- response shapes ----------

/** What anyone can see about a user. */
export type PublicUser = Omit<User, 'bankAdded' | 'address' | 'isAdmin'>

export interface Me extends PublicUser {
  phone: string
  address?: string
  bankAdded: boolean
  payout?: { method: 'upi' | 'bank'; masked: string }
  kyc?: { status: 'none' | 'pending' | 'verified' | 'rejected'; reason?: string }
  roles: ('user' | 'ops' | 'admin')[]
  opsCities: string[]
  isAdmin: boolean
  walletBalance?: number
  pointsBalance?: number
}

export type ApiListing = Listing & { updatedAt?: string; seller?: PublicUser }
export type ListingDetail = ApiListing & { qcChecklist: string[]; myThreadId?: string; agreedPrice?: number }
export type MyListing = ApiListing & { newOffers: number }

/** The API names the message time `createdAt`; `at` is added on the way in so the UI keeps one name. */
export type ApiMessage = ChatMessage & { threadId: string; createdAt: string }
type ThreadListing = Pick<Listing, 'id' | 'title' | 'price' | 'photos' | 'category' | 'status' | 'sellerCoversFee'>
export interface ApiThread extends Omit<Thread, 'messages'> {
  city: string
  lastMessageAt: string
  listing: ThreadListing | null
  buyer: PublicUser | null
  seller: PublicUser | null
  messages?: ApiMessage[]
  lastMessage?: ApiMessage
}

export type ApiOrder = Order & {
  listing: Pick<Listing, 'id' | 'title' | 'photos' | 'category' | 'area'> | null
  buyer: PublicUser | null
  seller: PublicUser | null
}

export interface LedgerEntry {
  id: string
  reason: string
  createdAt: string
}
export type WalletEntry = LedgerEntry & { amount: number }
export type PointsEntry = LedgerEntry & { points: number; expiresAt?: string }

export type ApiReview = Omit<Review, 'buyerId' | 'at'> & { buyerId: string | { id?: string; name: string }; createdAt: string }
export type ApiDonation = Omit<Donation, 'ngoId'> & { ngoId: string | { id: string; name: string; area: string } }
export type ApiCity = City & { pincodePrefixes: string[] }

export interface Page<T> {
  items: T[]
  page: number
  limit: number
  total: number
  hasMore: boolean
}

export const withAt = <M extends { createdAt: string }>(m: M) => ({ ...m, at: m.createdAt })

// ---------- endpoints ----------

export interface BrowseParams {
  city: string
  q?: string
  category?: Category | ''
  area?: string
  condition?: Condition | ''
  minPrice?: number
  maxPrice?: number
  freeProtection?: boolean
  sellerId?: string
  exclude?: string
  sort?: 'relevance' | 'newest' | 'price_asc' | 'price_desc'
  page?: number
  limit?: number
}

export type OrderStatusInput =
  | { status: 'pickup_scheduled'; slot: string }
  | { status: 'picked_up' | 'out_for_delivery' | 'delivered' | 'return_picked_up' | 'refunded' }
  | { status: 'qc'; checks: QcCheck[] }
  | { status: 'return_rejected'; note: string }

/** Order details sent to checkout; the API recomputes every amount. */
export interface OrderRequest {
  listingId: string
  payMethod: string
  usePoints: number
  useWallet: number
  address?: string
}

export type CheckoutRequest = { purpose: 'order'; order: OrderRequest } | { purpose: 'listing_deposit'; listing: NewListing }

export interface PaymentIntent {
  id: string
  purpose: 'order' | 'listing_deposit'
  amount: number
  status: 'created' | 'paid' | 'fulfilled' | 'refunded'
  /** The order or listing id the payment creates. */
  resultId: string
  error?: string
}

/** What the browser needs to open the gateway's checkout (Razorpay options, or the mock's order id). */
export type GatewayCheckout =
  | { provider: 'razorpay'; key: string; order_id: string; amount: number; currency: string; name: string; description: string; prefill: Record<string, string> }
  | { provider: 'mock'; orderId: string; amount: number }

export interface PaymentProof {
  orderRef: string
  paymentRef: string
  signature: string
}

export interface NewListing {
  title: string
  category: Category
  price: number
  condition: Condition
  city: string
  area: string
  pincode: string
  description: string
  details: Record<string, string>
  photos: string[]
  billAvailable: boolean
  sellerCoversFee: boolean
}

export const api = {
  // auth and profile
  requestOtp: (phone: string) => post<{ sent: boolean; expiresInSec: number }>('/auth/otp', { phone }),
  verifyOtp: (phone: string, code: string) => post<{ token: string; user: Me; isNew: boolean }>('/auth/verify', { phone, code }),
  me: () => get<Me>('/me'),
  updateMe: (patch_: { name?: string; city?: string; area?: string; address?: string }) => patch<Me>('/me', patch_),
  /** Starts ID verification. With a real KYC partner, `kycRedirectUrl` is the DigiLocker consent page. */
  verifyKyc: () => post<Me & { kycRedirectUrl?: string }>('/me/kyc'),
  refreshKyc: () => post<Me>('/me/kyc/refresh'),
  setPayout: (input: { method: 'upi'; upiId: string } | { method: 'bank'; accountNumber: string; ifsc: string; holderName?: string }) => put<Me>('/me/payout-account', input),
  wallet: () => get<{ balance: number; entries: WalletEntry[] }>('/me/wallet'),
  points: () => get<{ balance: number; entries: PointsEntry[] }>('/me/points'),

  // cities
  cities: () => get<{ items: ApiCity[] }>('/cities'),

  // listings
  browse: (p: BrowseParams) => get<Page<ApiListing>>('/listings', { ...p }),
  listing: (id: string) => get<ListingDetail>(`/listings/${id}`),
  createListing: (input: NewListing) => post<ApiListing>('/listings', input),
  boostListing: (id: string) => post<ApiListing>(`/listings/${id}/boost`),
  removeListing: (id: string) => del<ApiListing>(`/listings/${id}`),
  myListings: () => get<{ items: MyListing[]; usedThisMonth: number; freePerMonth: number }>('/me/listings'),
  uploadPhoto: (photo: Blob) => request<{ url: string }>('POST', '/uploads/photos', { raw: photo }),

  // users
  user: (id: string) => get<PublicUser>(`/users/${id}`),
  reviews: (userId: string) => get<{ items: ApiReview[] }>(`/users/${userId}/reviews`),

  // chat and offers
  startThread: (listingId: string) => post<ApiThread>('/threads', { listingId }),
  threads: () => get<{ items: ApiThread[] }>('/me/threads'),
  thread: (id: string) => get<ApiThread>(`/threads/${id}`),
  sendMessage: (threadId: string, text: string) => post<{ message: ApiMessage; masked: boolean }>(`/threads/${threadId}/messages`, { text }),
  makeOffer: (threadId: string, amount: number) => post<ApiMessage>(`/threads/${threadId}/offers`, { amount }),
  respondOffer: (offerId: string, reply: 'accept' | 'decline' | number) =>
    patch<{ messages: ApiMessage[] }>(`/offers/${offerId}`, typeof reply === 'number' ? { action: 'counter', amount: reply } : { action: reply }),

  // orders
  /** Direct order, only when wallet and points cover everything. Otherwise pay through `checkout`. */
  placeOrder: (input: OrderRequest) => post<ApiOrder>('/orders', input),

  // payments (gateway checkout for orders and the extra-listing deposit)
  checkout: (input: CheckoutRequest) => post<PaymentIntent & { checkout: GatewayCheckout }>('/payments/checkout', input),
  confirmPayment: (id: string, proof: PaymentProof) => post<PaymentIntent>(`/payments/${id}/confirm`, proof),
  payment: (id: string) => get<PaymentIntent>(`/payments/${id}`),
  order: (id: string) => get<ApiOrder>(`/orders/${id}`),
  myOrders: (role: 'buyer' | 'seller' | 'all' = 'all') => get<{ items: ApiOrder[] }>('/me/orders', { role }),
  setOrderStatus: (id: string, input: OrderStatusInput) => patch<ApiOrder>(`/orders/${id}/status`, input),
  confirmReceived: (id: string) => post<ApiOrder>(`/orders/${id}/confirm`),
  requestReturn: (id: string, reason: string) => post<ApiOrder>(`/orders/${id}/return`, { reason }),
  cancelOrder: (id: string) => post<ApiOrder>(`/orders/${id}/cancel`),
  addReview: (id: string, input: { stars: number; match: Review['match']; text: string }) => post<ApiReview>(`/orders/${id}/review`, input),

  // donations
  ngos: (city: string) => get<{ items: Ngo[] }>('/ngos', { city }),
  donate: (input: { title: string; category: Category; ngoId: string }) => post<ApiDonation>('/donations', input),
  myDonations: () => get<{ items: ApiDonation[] }>('/me/donations'),

  // ops console (ops: own cities only; admin: all)
  opsListings: (city?: string) => get<{ items: ApiListing[] }>('/admin/listings', { city, status: 'pending_review' }),
  moderateListing: (id: string, approve: boolean, reason?: string) => patch<ApiListing>(`/admin/listings/${id}`, { approve, reason }),
  opsOrders: (city?: string, status?: OrderStatus) => get<{ items: ApiOrder[] }>('/admin/orders', { city, status }),
  opsDonations: (city?: string) => get<{ items: ApiDonation[] }>('/admin/donations', { city }),
  advanceDonation: (id: string) => post<ApiDonation>(`/admin/donations/${id}/advance`),
}
