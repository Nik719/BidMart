// Required env: JWT_SECRET, JWT_TTL
import jwt from 'jsonwebtoken'
import type { SignOptions } from 'jsonwebtoken'
import type { NextFunction, Request, Response } from 'express'
import { env } from '../config/env'
import { forbidden, unauthorized } from '../lib/errors'
import { User } from '../models'
import type { Role, UserDoc } from '../models'

declare module 'express-serve-static-core' {
  interface Request {
    user?: UserDoc
  }
}

interface TokenPayload {
  sub: string
}

export function signToken(userId: string): string {
  return jwt.sign({ sub: userId } satisfies TokenPayload, env.JWT_SECRET, { expiresIn: env.JWT_TTL as SignOptions['expiresIn'] })
}

export async function userFromToken(token: string | undefined): Promise<UserDoc | null> {
  if (!token) return null
  let payload: TokenPayload
  try {
    payload = jwt.verify(token, env.JWT_SECRET) as TokenPayload
  } catch {
    throw unauthorized('Token invalid or expired')
  }
  // Load the user on every request (one indexed read) so a role or city change applies at once,
  // instead of trusting roles baked into a 7-day token.
  return User.findById(payload.sub)
}

const bearer = (req: Request) => req.headers.authorization?.match(/^Bearer (.+)$/)?.[1]

export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const user = await userFromToken(bearer(req))
  if (!user) throw unauthorized()
  req.user = user
  next()
}

/** Attaches the user when a valid token is sent, but lets anonymous visitors through (browse, item page). */
export async function optionalAuth(req: Request, _res: Response, next: NextFunction) {
  const token = bearer(req)
  if (token) req.user = (await userFromToken(token)) ?? undefined
  next()
}

export const requireRole =
  (...roles: Role[]) =>
  (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) throw unauthorized()
    if (!req.user.roles.some((r) => roles.includes(r as Role))) throw forbidden()
    next()
  }

/** The authenticated user. Only call after `requireAuth`. */
export function me(req: Request): UserDoc {
  if (!req.user) throw unauthorized()
  return req.user
}

export const isAdmin = (u: UserDoc) => u.roles.includes('admin')
export const isOps = (u: UserDoc) => u.roles.includes('ops') || isAdmin(u)

/** Ops staff may act only in their own cities; admins everywhere. */
export function canOperateIn(u: UserDoc, city: string): boolean {
  return isAdmin(u) || (u.roles.includes('ops') && u.opsCities.includes(city))
}

/** Mongo filter that limits an ops query to the cities this user operates in. */
export function opsCityFilter(u: UserDoc): Record<string, unknown> {
  return isAdmin(u) ? {} : { city: { $in: u.opsCities } }
}
