// Required env: MONGO_URL, JWT_SECRET. Optional: PORT, REDIS_URL, CORS_ORIGINS (see .env.example)
import { createServer } from 'node:http'
import { createApp } from './app'
import { env } from './config/env'
import { connectDb, disconnectDb } from './db/connect'
import { startJobs, stopJobs } from './jobs/settlement'
import { logger } from './lib/logger'
import { attachSockets, closeSockets } from './realtime/socket'

async function main() {
  await connectDb(env.MONGO_URL)
  const server = createServer(createApp())
  attachSockets(server)
  await startJobs()
  server.listen(env.PORT, () => logger.info(`BidMart API on http://localhost:${env.PORT}`))

  const shutdown = async (signal: string) => {
    logger.info({ signal }, 'shutting down')
    server.close()
    await closeSockets()
    await stopJobs()
    await disconnectDb()
    process.exit(0)
  }
  process.on('SIGTERM', () => void shutdown('SIGTERM'))
  process.on('SIGINT', () => void shutdown('SIGINT'))
}

main().catch((err) => {
  logger.fatal({ err }, 'failed to start')
  process.exit(1)
})
