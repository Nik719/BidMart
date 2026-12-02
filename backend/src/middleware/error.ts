import type { NextFunction, Request, Response } from 'express'
import mongoose from 'mongoose'
import { ZodError } from 'zod'
import { isProd } from '../config/env'
import { HttpError } from '../lib/errors'
import { logger } from '../lib/logger'

export function notFoundHandler(_req: Request, res: Response) {
  res.status(404).json({ message: 'Route not found', code: 'not_found' })
}

// Express 5 forwards rejected promises from async handlers here, so controllers don't need try/catch.
export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  let status = 500
  let message = 'Something went wrong'
  let code = 'internal'
  let details: unknown

  if (err instanceof HttpError) {
    ;({ status, message } = err)
    code = err.code ?? 'error'
  } else if (err instanceof ZodError) {
    status = 400
    code = 'validation'
    message = err.issues[0] ? `${err.issues[0].path.join('.') || 'body'}: ${err.issues[0].message}` : 'Invalid input'
    details = err.issues.map((i) => ({ path: i.path.join('.'), message: i.message }))
  } else if (err instanceof mongoose.Error.CastError) {
    status = 400
    code = 'invalid_id'
    message = `Invalid ${err.path}`
  } else if (err instanceof mongoose.Error.ValidationError) {
    status = 400
    code = 'validation'
    message = Object.values(err.errors)[0]?.message ?? 'Invalid input'
  } else if (typeof err === 'object' && err && 'type' in err && err.type === 'entity.parse.failed') {
    status = 400
    code = 'invalid_json'
    message = 'Request body is not valid JSON'
  } else if (typeof err === 'object' && err && 'type' in err && err.type === 'entity.too.large') {
    status = 413
    code = 'too_large'
    message = 'File is too large'
  }

  if (status >= 500) logger.error({ err, path: req.path }, 'unhandled error')
  res.status(status).json({ message, code, ...(details ? { details } : {}), ...(!isProd && status >= 500 && err instanceof Error ? { stack: err.stack } : {}) })
}
