import { Schema, model } from 'mongoose'
import type { HydratedDocumentFromSchema } from 'mongoose'
import { baseOptions } from './options'

export const CATEGORIES = ['phones', 'laptops', 'gaming', 'cameras', 'appliances', 'furniture', 'cycles', 'books', 'other'] as const
export const CONDITIONS = ['like_new', 'good', 'fair'] as const
export const LISTING_STATUSES = ['pending_review', 'live', 'reserved', 'sold', 'removed'] as const

const listingSchema = new Schema(
  {
    sellerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    city: { type: String, ref: 'City', required: true },
    area: { type: String, required: true },
    pincode: { type: String, required: true, match: /^\d{6}$/ },
    title: { type: String, required: true, trim: true, maxlength: 100 },
    category: { type: String, enum: CATEGORIES, required: true },
    price: { type: Number, required: true, min: 1 },
    condition: { type: String, enum: CONDITIONS, required: true },
    description: { type: String, default: '', maxlength: 2000 },
    details: { type: Map, of: String, default: {} },
    photos: { type: [String], default: [] },
    billAvailable: { type: Boolean, default: false },
    sellerCoversFee: { type: Boolean, default: false },
    status: { type: String, enum: LISTING_STATUSES, default: 'pending_review' },
    views: { type: Number, default: 0 },
    boostedUntil: Date,
    extraDeposit: Number,
    depositPaymentRef: String,
    moderation: { by: { type: Schema.Types.ObjectId, ref: 'User' }, at: Date, reason: String },
  },
  baseOptions,
)

// Browse: every query is scoped to one city and status, then filtered by category and sorted by date or price.
listingSchema.index({ city: 1, status: 1, category: 1, createdAt: -1 })
listingSchema.index({ city: 1, status: 1, price: 1 })
listingSchema.index({ city: 1, status: 1, boostedUntil: -1 })
// "My listings" and the free-listings-per-month count.
listingSchema.index({ sellerId: 1, createdAt: -1 })
listingSchema.index({ title: 'text', description: 'text' }, { weights: { title: 5, description: 1 } })

export type ListingDoc = HydratedDocumentFromSchema<typeof listingSchema>
export const Listing = model('Listing', listingSchema)
