import mongoose from 'mongoose'
import type { ClientSession } from 'mongoose'

/**
 * Runs `fn` inside a MongoDB transaction. Every money or status change goes through here so a refund,
 * its ledger entries and the order status are written together or not at all. `withTransaction`
 * retries on transient write conflicts, which is how two concurrent spends of the same wallet are serialised.
 */
export async function withTxn<T>(fn: (session: ClientSession) => Promise<T>): Promise<T> {
  const session = await mongoose.startSession()
  try {
    let result!: T
    await session.withTransaction(async () => {
      result = await fn(session)
    })
    return result
  } finally {
    await session.endSession()
  }
}
