import { Schema, model } from 'mongoose'
import { baseOptions } from './options'

// Append-only ledgers. Balances are sums over entries, so history and balance can never disagree.

const walletSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    amount: { type: Number, required: true }, // rupees; negative = spent
    reason: { type: String, required: true },
    orderId: { type: Schema.Types.ObjectId, ref: 'Order' },
  },
  baseOptions,
)
walletSchema.index({ userId: 1, createdAt: -1 })
export const WalletEntry = model('WalletEntry', walletSchema)

const pointsSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    points: { type: Number, required: true }, // negative = spent
    reason: { type: String, required: true },
    expiresAt: Date, // set on earned points only (6 months)
    orderId: { type: Schema.Types.ObjectId, ref: 'Order' },
  },
  baseOptions,
)
pointsSchema.index({ userId: 1, createdAt: -1 })
export const PointsEntry = model('PointsEntry', pointsSchema)
