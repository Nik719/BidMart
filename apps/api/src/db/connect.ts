import mongoose from 'mongoose'
import { logger } from '../lib/logger'

export async function connectDb(url: string): Promise<typeof mongoose> {
  mongoose.set('strictQuery', true)
  await mongoose.connect(url, { serverSelectionTimeoutMS: 10_000 })
  logger.info({ db: mongoose.connection.name }, 'MongoDB connected')
  return mongoose
}

export async function disconnectDb(): Promise<void> {
  await mongoose.disconnect()
}
