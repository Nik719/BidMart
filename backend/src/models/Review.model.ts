import { Schema, model } from 'mongoose'
import { baseOptions } from './options'

const reviewSchema = new Schema(
  {
    listingId: { type: Schema.Types.ObjectId, ref: 'Listing', required: true },
    orderId: { type: Schema.Types.ObjectId, ref: 'Order', required: true, unique: true }, // one review per order
    buyerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    sellerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    stars: { type: Number, min: 1, max: 5, required: true },
    match: { type: String, enum: ['yes', 'partly', 'no'], required: true },
    text: { type: String, default: '', maxlength: 1000 },
    sellerReply: String,
  },
  baseOptions,
)
reviewSchema.index({ sellerId: 1, createdAt: -1 })
export const Review = model('Review', reviewSchema)
