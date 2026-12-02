// Optional env: REDIS_URL. With Redis, each delivered order gets a BullMQ delayed job at the end of its
// guarantee window. Without it (local dev, tests) a timer sweeps for due orders instead. Either way a
// periodic sweep also runs, so an order is never stuck if a job was lost or Redis was down.
import { Queue, Worker } from 'bullmq'
import { Redis } from 'ioredis'
import { env } from '../config/env'
import { logger } from '../lib/logger'
import { Order } from '../models'

const QUEUE = 'settlement'
const SWEEP_EVERY_MS = 15 * 60_000

let queue: Queue | undefined
let worker: Worker | undefined
let timer: NodeJS.Timeout | undefined
let redis: Redis | undefined

// Imported lazily: orders.ts imports this file, and this file needs completeOrder from orders.ts.
const orders = () => import('../modules/orders')

/** Pays out every delivered order whose guarantee has ended, retries payouts that failed and finishes stuck payments. */
export async function settleDueOrders(): Promise<number> {
  const { completeOrder, payoutSeller } = await orders()
  const due = await Order.find({ status: 'delivered', settleAfter: { $lte: new Date() } }).select('_id').limit(500)
  let settled = 0
  for (const o of due) if (await completeOrder(o._id, 'system')) settled++
  const unpaid = await Order.find({ status: 'completed', payout: { $exists: true }, 'payout.ref': { $exists: false } }).limit(500)
  for (const o of unpaid) await payoutSeller(o).catch((err) => logger.error({ err, orderId: o.id }, 'payout retry failed'))
  // Captured payments whose order was never written (crash or failed refund) are finished here.
  const { recoverPaidIntents } = await import('../modules/payments')
  await recoverPaidIntents()
  if (settled) logger.info({ settled }, 'guarantee window ended: sellers paid')
  return settled
}

export async function scheduleSettlement(orderId: string, at: Date): Promise<void> {
  if (!queue) return // the sweep will pick it up
  // jobId makes scheduling idempotent: delivering twice cannot pay twice (completeOrder is idempotent too).
  await queue.add('settle', { orderId }, { jobId: `settle-${orderId}`, delay: Math.max(0, at.getTime() - Date.now()), removeOnComplete: 1000, removeOnFail: 5000, attempts: 5, backoff: { type: 'exponential', delay: 60_000 } })
}

export async function startJobs(): Promise<void> {
  if (!env.REDIS_URL) {
    timer = setInterval(() => void settleDueOrders().catch((err) => logger.error({ err }, 'sweep failed')), SWEEP_EVERY_MS)
    logger.info('Settlement: REDIS_URL not set, using an in-process sweep')
    return
  }
  // BullMQ needs maxRetriesPerRequest: null so blocking commands are not cut off.
  redis = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null })
  queue = new Queue(QUEUE, { connection: redis })
  worker = new Worker(
    QUEUE,
    async (job) => {
      if (job.name === 'sweep') return settleDueOrders()
      const { completeOrder } = await orders()
      await completeOrder(job.data.orderId as string, 'system')
    },
    { connection: redis, concurrency: 5 },
  )
  worker.on('failed', (job, err) => logger.error({ err, jobId: job?.id }, 'settlement job failed'))
  await queue.upsertJobScheduler('settlement-sweep', { every: SWEEP_EVERY_MS }, { name: 'sweep' })
  logger.info('Settlement: BullMQ worker started')
}

export async function stopJobs(): Promise<void> {
  if (timer) clearInterval(timer)
  await worker?.close()
  await queue?.close()
  redis?.disconnect()
  timer = worker = queue = redis = undefined
}
