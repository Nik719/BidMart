import { Schema, model } from 'mongoose'
import type { HydratedDocumentFromSchema } from 'mongoose'
import { baseOptions } from './options'

/**
 * One checkout with the payment gateway. It holds the buyer's request (the order or listing to create) so
 * the result can be created exactly once, whichever arrives first: the browser's confirmation or the
 * gateway's webhook.
 *   created   gateway order opened, buyer is paying
 *   paid      money captured; the order/listing is being created
 *   fulfilled order/listing created (resultId)
 *   refunded  money captured but the order could not be created (item sold meanwhile): refunded in full
 */
const paymentIntentSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    purpose: { type: String, enum: ['order', 'listing_deposit'], required: true },
    amount: { type: Number, required: true, min: 1 },
    provider: { type: String, required: true },
    gatewayOrderRef: { type: String, required: true, unique: true },
    // The id the order or listing will get, fixed now so creating it twice is impossible.
    resultId: { type: Schema.Types.ObjectId, required: true },
    input: { type: Schema.Types.Mixed, required: true },
    status: { type: String, enum: ['created', 'paid', 'fulfilled', 'refunded'], default: 'created' },
    paymentRef: String,
    refundRef: String,
    error: String,
    paidAt: Date,
  },
  baseOptions,
)
paymentIntentSchema.index({ userId: 1, createdAt: -1 })
// The recovery sweep looks for captured payments whose order was never written (e.g. a crash mid-way).
paymentIntentSchema.index({ status: 1, paidAt: 1 })

export type PaymentIntentDoc = HydratedDocumentFromSchema<typeof paymentIntentSchema>
export const PaymentIntent = model('PaymentIntent', paymentIntentSchema)

/** Gateway webhook ids already handled, so a redelivered webhook does nothing. Kept 30 days. */
const webhookEventSchema = new Schema({ _id: { type: String }, type: String, at: { type: Date, default: Date.now, expires: 30 * 24 * 3600 } }, { versionKey: false })
export const WebhookEvent = model('WebhookEvent', webhookEventSchema)
