import type { NextFunction, Request, Response } from 'express'
import type { z } from 'zod'

/**
 * Validates and replaces req.body / req.query with the parsed (coerced, defaulted) value.
 * Express 5 makes req.query a getter, so the parsed query is stored on res.locals.query instead.
 */
export const body =
  <T extends z.ZodType>(schema: T) =>
  (req: Request, _res: Response, next: NextFunction) => {
    req.body = schema.parse(req.body ?? {})
    next()
  }

export const query =
  <T extends z.ZodType>(schema: T) =>
  (req: Request, res: Response, next: NextFunction) => {
    res.locals.query = schema.parse(req.query)
    next()
  }
