// Required env: see config/env.ts
import cors from 'cors'
import express from 'express'
import helmet from 'helmet'
import mongoose from 'mongoose'
import { pinoHttp } from 'pino-http'
import { corsOrigins, env } from './config/env'
import { logger } from './lib/logger'
import { errorHandler, notFoundHandler } from './middleware/error'
import { adminRouter } from './modules/admin'
import { authRouter } from './modules/auth'
import { citiesRouter } from './modules/cities'
import { donationsRouter, ngosRouter } from './modules/donations'
import { listingsRouter } from './modules/listings'
import { meRouter } from './modules/me'
import { ordersRouter } from './modules/orders'
import { paymentsRouter, webhooksRouter } from './modules/payments'
import { offersRouter, threadsRouter } from './modules/threads'
import { uploadsRouter } from './modules/uploads'
import { usersRouter } from './modules/users'
import { providers } from './providers'
import { LocalDiskStorage } from './providers/localDisk'

export function createApp() {
  const app = express()
  app.disable('x-powered-by')
  app.set('trust proxy', 1) // behind one load balancer; needed for per-IP rate limits
  app.use(helmet())
  app.use(cors({ origin: corsOrigins, credentials: true }))
  // Webhooks read the raw body to check the gateway's signature, so they come before the JSON parser.
  app.use('/webhooks', webhooksRouter)
  app.use(express.json({ limit: '100kb' }))
  if (env.NODE_ENV !== 'test') app.use(pinoHttp({ logger }))

  app.get('/health', (_req, res) => {
    const db = mongoose.connection.readyState === 1
    res.status(db ? 200 : 503).json({ ok: db })
  })

  app.use('/auth', authRouter)
  app.use('/cities', citiesRouter)
  app.use('/listings', listingsRouter)
  app.use('/threads', threadsRouter)
  app.use('/offers', offersRouter)
  app.use('/orders', ordersRouter)
  app.use('/payments', paymentsRouter)
  app.use('/me', meRouter)
  app.use('/users', usersRouter)
  app.use('/ngos', ngosRouter)
  app.use('/donations', donationsRouter)
  app.use('/admin', adminRouter)
  app.use('/uploads', uploadsRouter)

  // Local photo storage: serve the files. Photo names are random and never reused, so cache them forever.
  // Helmet's same-origin resource policy is relaxed here because the web app runs on another origin.
  if (providers.storage instanceof LocalDiskStorage)
    app.use(
      '/uploads',
      express.static(providers.storage.dir, {
        immutable: true,
        maxAge: '365d',
        index: false,
        dotfiles: 'deny',
        setHeaders: (res) => res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin'),
      }),
    )

  app.use(notFoundHandler)
  app.use(errorHandler)
  return app
}
