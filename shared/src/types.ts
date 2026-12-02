export type Category = 'phones' | 'laptops' | 'gaming' | 'cameras' | 'appliances' | 'furniture' | 'cycles' | 'books' | 'other'

export type Condition = 'like_new' | 'good' | 'fair'

export interface City {
  id: string // slug, e.g. 'bengaluru'
  name: string
  state: string
  areas: string[]
  active: boolean
}

export interface User {
  id: string
  name: string
  /** City slug. Optional so the single-city prototype data still type-checks. */
  city?: string
  area: string
  phoneVerified: boolean
  kycVerified: boolean
  joinedAt: string
  rating: number
  ratingCount: number
  salesCount: number
  replyMins: number
  bankAdded: boolean
  isAdmin?: boolean
  address?: string
}

export interface Listing {
  id: string
  sellerId: string
  title: string
  city?: string
  category: Category
  price: number
  condition: Condition
  area: string
  pincode: string
  description: string
  details: Record<string, string>
  photos: string[]
  billAvailable: boolean
  sellerCoversFee: boolean
  status: 'pending_review' | 'live' | 'reserved' | 'sold' | 'removed'
  createdAt: string
  views: number
  boostedUntil?: string
  extraDeposit?: number
}

export interface ChatMessage {
  id: string
  from: string
  text: string
  at: string
  kind: 'text' | 'offer' | 'system'
  offer?: { amount: number; status: 'pending' | 'accepted' | 'declined' | 'countered' }
  masked?: boolean
}

export interface Thread {
  id: string
  listingId: string
  buyerId: string
  sellerId: string
  messages: ChatMessage[]
  agreedPrice?: number
}

/** Managed order flow, inspired by managed C2C marketplaces: pickup → quality check → delivery → 3-day guarantee. */
export type OrderStatus =
  | 'placed' // paid, money held, waiting for pickup slot
  | 'pickup_scheduled'
  | 'picked_up'
  | 'qc_passed'
  | 'qc_failed' // buyer refunded, item returned to seller
  | 'out_for_delivery'
  | 'delivered' // 3-day guarantee window running
  | 'return_requested'
  | 'return_picked_up'
  | 'refunded'
  | 'completed' // seller paid
  | 'cancelled'

export interface QcCheck {
  item: string
  pass: boolean
  note?: string
}

export interface OrderEvent {
  status: OrderStatus
  at: string
  note?: string
}

export interface Order {
  id: string
  city?: string
  listingId: string
  buyerId: string
  sellerId: string
  price: number
  protectionFee: number
  deliveryFee: number
  feePaidBySeller: boolean
  pointsUsed: number
  walletUsed: number
  payMethod: string
  address: string
  status: OrderStatus
  events: OrderEvent[]
  qc?: QcCheck[]
  pickupSlot?: string
  returnReason?: string
  cancellationFee?: number
  createdAt: string
  deliveredAt?: string
  reviewed?: boolean
}

export interface Review {
  id: string
  listingId: string
  orderId: string
  buyerId: string
  sellerId: string
  stars: number
  match: 'yes' | 'partly' | 'no'
  text: string
  at: string
  sellerReply?: string
}

export interface WalletEntry {
  id: string
  amount: number
  reason: string
  at: string
}

export interface PointsEntry {
  id: string
  points: number
  reason: string
  at: string
  expiresAt?: string
}

export interface Ngo {
  id: string
  name: string
  city?: string
  area: string
  accepts: string[]
  verified: boolean
}

export interface Donation {
  id: string
  donorId: string
  ngoId: string
  city?: string
  title: string
  category: Category
  status: 'listed' | 'assigned' | 'collected' | 'confirmed'
  createdAt: string
}
