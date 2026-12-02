import { Schema, model } from 'mongoose'
import type { HydratedDocumentFromSchema } from 'mongoose'
import { baseOptions } from './options'

export const ORDER_STATUSES = [
  'placed', 'pickup_scheduled', 'picked_up', 'qc_passed', 'qc_failed', 'out_for_delivery', 'delivered',
  'return_requested', 'return_picked_up', 'refunded', 'completed', 'cancelled',
] as const

const eventSchema = new Schema({ status: { type: String, enum: ORDER_STATUSES, required: true }, at: { type: Date, default: Date.now }, note: String, by: String }, { _id: false })
const qcSchema = new Schema({ item: { type: String, required: true }, pass: { type: Boolean, required: true }, note: String }, { _id: false })
// `status` is filled in by gateway webhooks (refund.processed, payout.processed / reversed / failed).
const moneyMoveSchema = new Schema(
  { amount: Number, to: { type: String, enum: ['wallet', 'source', 'bank'] }, ref: String, reason: String, at: { type: Date, default: Date.now }, status: String, failure: String },
  { _id: false },
)

const orderSchema = new Schema(
  {
    listingId: { type: Schema.Types.ObjectId, ref: 'Listing', required: true },
    buyerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    sellerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    city: { type: String, required: true },
    price: { type: Number, required: true },
    protectionFee: { type: Number, required: true },
    deliveryFee: { type: Number, required: true },
    feePaidBySeller: { type: Boolean, default: false },
    pointsUsed: { type: Number, default: 0 },
    walletUsed: { type: Number, default: 0 },
    payMethod: { type: String, required: true },
    address: { type: String, required: true },
    status: { type: String, enum: ORDER_STATUSES, default: 'placed' },
    events: { type: [eventSchema], default: [] },
    qc: { type: [qcSchema], default: undefined },
    pickupSlot: String,
    returnReason: String,
    cancellationFee: Number,
    deliveredAt: Date,
    // When the 3-day guarantee ends. Indexed so the settlement sweep finds due orders cheaply.
    settleAfter: Date,
    reviewed: { type: Boolean, default: false },
    // Gateway side: what the buyer paid outside the wallet, and every refund and payout made.
    payment: { provider: String, ref: String, amount: Number, status: { type: String, enum: ['captured', 'refunded', 'partially_refunded'] } },
    refunds: { type: [moneyMoveSchema], default: [] },
    payout: { type: moneyMoveSchema, default: undefined },
  },
  baseOptions,
)

orderSchema.index({ buyerId: 1, createdAt: -1 })
orderSchema.index({ sellerId: 1, createdAt: -1 })
// Ops pipeline per city.
orderSchema.index({ city: 1, status: 1, createdAt: -1 })
orderSchema.index({ status: 1, settleAfter: 1 })
orderSchema.index({ listingId: 1 })

export type OrderDoc = HydratedDocumentFromSchema<typeof orderSchema>
export const Order = model('Order', orderSchema)
