import { Schema, model } from 'mongoose'
import type { HydratedDocumentFromSchema } from 'mongoose'
import { baseOptions } from './options'

const threadSchema = new Schema(
  {
    listingId: { type: Schema.Types.ObjectId, ref: 'Listing', required: true },
    buyerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    sellerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    city: { type: String, required: true },
    agreedPrice: Number,
    lastMessageAt: { type: Date, default: Date.now },
  },
  baseOptions,
)

// One conversation per buyer per listing; starting a chat twice returns the existing thread.
threadSchema.index({ listingId: 1, buyerId: 1 }, { unique: true })
threadSchema.index({ buyerId: 1, lastMessageAt: -1 })
threadSchema.index({ sellerId: 1, lastMessageAt: -1 })

export type ThreadDoc = HydratedDocumentFromSchema<typeof threadSchema>
export const Thread = model('Thread', threadSchema)

// Messages get their own collection: a busy thread would otherwise grow one document without limit.
const messageSchema = new Schema(
  {
    threadId: { type: Schema.Types.ObjectId, ref: 'Thread', required: true },
    from: { type: String, required: true }, // user id, or 'system'
    kind: { type: String, enum: ['text', 'offer', 'system'], required: true },
    text: { type: String, default: '', maxlength: 1000 },
    offer: {
      type: new Schema({ amount: { type: Number, min: 1, required: true }, status: { type: String, enum: ['pending', 'accepted', 'declined', 'countered'], default: 'pending' } }, { _id: false }),
      default: undefined,
    },
    masked: Boolean,
  },
  baseOptions,
)

messageSchema.index({ threadId: 1, createdAt: 1 })

export type MessageDoc = HydratedDocumentFromSchema<typeof messageSchema>
export const Message = model('Message', messageSchema)
