import { pino } from 'pino'
import { env } from '../config/env'

export const logger = pino({
  level: env.NODE_ENV === 'test' ? 'silent' : env.NODE_ENV === 'production' ? 'info' : 'debug',
  // Phone numbers and tokens must never reach the logs.
  redact: ['req.headers.authorization', 'phone', '*.phone', 'code', '*.code'],
})
