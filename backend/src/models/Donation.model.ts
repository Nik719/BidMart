import { Schema, model } from 'mongoose'
import { baseOptions } from './options'
import { CATEGORIES } from './Listing.model'

const ngoSchema = new Schema(
  {
    name: { type: String, required: true },
    city: { type: String, ref: 'City', required: true },
    area: { type: String, required: true },
    accepts: { type: [String], enum: CATEGORIES, default: [] },
    verified: { type: Boolean, default: false },
  },
  baseOptions,
)
ngoSchema.index({ city: 1, verified: 1 })
export const Ngo = model('Ngo', ngoSchema)

export const DONATION_STATUSES = ['listed', 'assigned', 'collected', 'confirmed'] as const

const donationSchema = new Schema(
  {
    donorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    ngoId: { type: Schema.Types.ObjectId, ref: 'Ngo', required: true },
    city: { type: String, required: true },
    title: { type: String, required: true, maxlength: 100 },
    category: { type: String, enum: CATEGORIES, required: true },
    status: { type: String, enum: DONATION_STATUSES, default: 'listed' },
  },
  baseOptions,
)
donationSchema.index({ donorId: 1, createdAt: -1 })
donationSchema.index({ city: 1, status: 1 })
export const Donation = model('Donation', donationSchema)
