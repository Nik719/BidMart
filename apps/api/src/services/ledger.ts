import { RULES, addMonths } from '@bidmart/shared/rules'
import { Types } from 'mongoose'
import type { ClientSession } from 'mongoose'
import { badRequest } from '../lib/errors'
import { PointsEntry, User, WalletEntry } from '../models'

type Id = Types.ObjectId | string

/**
 * Touch the user's ledgerVersion inside the transaction. Two transactions spending the same user's
 * balance now write the same document, so MongoDB aborts one with a write conflict and
 * `withTransaction` retries it against the new balance. Without this, both could read the old
 * balance and overspend.
 */
async function lockLedger(userId: Id, session: ClientSession) {
  await User.updateOne({ _id: userId }, { $inc: { ledgerVersion: 1 } }, { session })
}

export async function walletBalance(userId: Id, session?: ClientSession): Promise<number> {
  const [row] = await WalletEntry.aggregate<{ total: number }>([{ $match: { userId: toId(userId) } }, { $group: { _id: null, total: { $sum: '$amount' } } }]).session(session ?? null)
  return row?.total ?? 0
}

/** Same rule as the prototype: earned points count until they expire; spends always count. */
export async function pointsBalance(userId: Id, session?: ClientSession): Promise<number> {
  const now = new Date()
  const [row] = await PointsEntry.aggregate<{ total: number }>([
    { $match: { userId: toId(userId), $or: [{ points: { $lt: 0 } }, { expiresAt: null }, { expiresAt: { $gt: now } }] } },
    { $group: { _id: null, total: { $sum: '$points' } } },
  ]).session(session ?? null)
  return row?.total ?? 0
}

export async function creditWallet(userId: Id, amount: number, reason: string, session: ClientSession, orderId?: Id) {
  if (amount === 0) return
  await lockLedger(userId, session)
  await WalletEntry.create([{ userId, amount, reason, orderId }], { session })
}

export async function spendWallet(userId: Id, amount: number, reason: string, session: ClientSession, orderId?: Id) {
  if (amount <= 0) return
  await lockLedger(userId, session)
  if ((await walletBalance(userId, session)) < amount) throw badRequest('Not enough wallet balance', 'insufficient_wallet')
  await WalletEntry.create([{ userId, amount: -amount, reason, orderId }], { session })
}

export async function earnPoints(userId: Id, points: number, reason: string, session: ClientSession, orderId?: Id) {
  if (points <= 0) return
  await lockLedger(userId, session)
  await PointsEntry.create([{ userId, points, reason, orderId, expiresAt: addMonths(new Date(), RULES.points.expiryMonths) }], { session })
}

export async function spendPoints(userId: Id, points: number, reason: string, session: ClientSession, orderId?: Id) {
  if (points <= 0) return
  await lockLedger(userId, session)
  if ((await pointsBalance(userId, session)) < points) throw badRequest('Not enough points', 'insufficient_points')
  await PointsEntry.create([{ userId, points: -points, reason, orderId }], { session })
}

/** Returning spent points (refunds) gives them a fresh expiry, like the prototype. */
export const returnPoints = earnPoints

function toId(id: Id) {
  return typeof id === 'string' ? new Types.ObjectId(id) : id
}
