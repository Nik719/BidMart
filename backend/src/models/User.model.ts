import { Schema, model } from 'mongoose'
import type { HydratedDocumentFromSchema, InferSchemaType } from 'mongoose'
import { baseOptions } from './options'

export const ROLES = ['user', 'ops', 'admin'] as const
export type Role = (typeof ROLES)[number]

const userSchema = new Schema(
  {
    // E.164 without the plus, e.g. 919876543210. Unique because the phone number is the login.
    phone: { type: String, required: true, unique: true },
    name: { type: String, default: '', trim: true, maxlength: 60 },
    city: { type: String, ref: 'City', index: true },
    area: { type: String, default: '' },
    address: { type: String, maxlength: 300 },
    roles: { type: [String], enum: ROLES, default: ['user'] },
    // Ops staff only see and act on listings and orders in these cities. Admins see every city.
    opsCities: { type: [String], default: [] },
    kyc: {
      status: { type: String, enum: ['none', 'pending', 'verified', 'rejected'], default: 'none' },
      provider: String,
      ref: String,
      verifiedAt: Date,
      // Only the name on the ID and the last 4 digits are kept; never the full Aadhaar number.
      name: String,
      docLast4: String,
      reason: String,
    },
    payout: {
      method: { type: String, enum: ['upi', 'bank'] },
      masked: String, // e.g. "ravi@okicici" -> "ra••@okicici"; the full account sits with the payments provider
      ref: String, // the gateway's fund account id (RazorpayX) that payouts go to
      provider: String,
    },
    rating: { type: Number, default: 0 },
    ratingCount: { type: Number, default: 0 },
    salesCount: { type: Number, default: 0 },
    replyMins: { type: Number, default: 0 },
    // Bumped inside every wallet/points transaction so concurrent spends by the same user conflict and retry.
    ledgerVersion: { type: Number, default: 0, select: false },
  },
  baseOptions,
)

export type UserFields = InferSchemaType<typeof userSchema>
export type UserDoc = HydratedDocumentFromSchema<typeof userSchema>
export const User = model('User', userSchema)
