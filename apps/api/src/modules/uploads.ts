// Required env: UPLOAD_DIR, PUBLIC_URL (via providers.storage)
import { randomBytes } from 'node:crypto'
import express, { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import { env } from '../config/env'
import { badRequest } from '../lib/errors'
import { me, requireAuth } from '../middleware/auth'
import { providers } from '../providers'

export const MAX_PHOTO_BYTES = 5 * 1024 * 1024

/** Recognises the image by its first bytes, not by the client's Content-Type header. */
export function sniffImage(buf: Buffer): { ext: string; type: string } | null {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { ext: 'jpg', type: 'image/jpeg' }
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { ext: 'png', type: 'image/png' }
  if (buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return { ext: 'webp', type: 'image/webp' }
  return null
}

/** The prefix every photo a user uploads is stored under; listings only accept URLs under their seller's prefix. */
export const photoPrefix = (userId: string) => `photos/${userId}/`

// Per user, not per IP: 6 photos a listing, generous room for retries and several listings.
const uploadLimiter = rateLimit({
  windowMs: 60 * 60_000,
  limit: 120,
  keyGenerator: (req) => String(req.user?.id),
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: () => env.NODE_ENV === 'test',
})

export const uploadsRouter = Router()

/**
 * Upload one listing photo as the raw request body (Content-Type image/jpeg, image/png or image/webp,
 * at most 5 MB). The web app resizes photos before sending, so a typical upload is 200–400 KB.
 */
uploadsRouter.post(
  '/photos',
  requireAuth,
  uploadLimiter,
  express.raw({ type: ['image/jpeg', 'image/png', 'image/webp'], limit: MAX_PHOTO_BYTES }),
  async (req, res) => {
    const data = req.body
    if (!Buffer.isBuffer(data) || data.length === 0) throw badRequest('Send a JPEG, PNG or WebP photo', 'bad_image')
    const kind = sniffImage(data)
    if (!kind) throw badRequest('Send a JPEG, PNG or WebP photo', 'bad_image')
    const key = `${photoPrefix(me(req).id)}${randomBytes(12).toString('hex')}.${kind.ext}`
    const { url } = await providers.storage.put(key, data, kind.type)
    res.status(201).json({ url })
  },
)
