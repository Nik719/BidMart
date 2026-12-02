import { Schema, model } from 'mongoose'

const otpSchema = new Schema({
  phone: { type: String, required: true, index: true },
  codeHash: { type: String, required: true },
  attempts: { type: Number, default: 0 },
  // TTL index: MongoDB deletes the code by itself once it expires.
  expiresAt: { type: Date, required: true, expires: 0 },
  createdAt: { type: Date, default: Date.now },
})

export const Otp = model('Otp', otpSchema)
