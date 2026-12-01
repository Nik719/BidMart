// Required env: JWT_SECRET. Optional: DEMO_OTP (mock SMS only).
import { createHash, randomInt, timingSafeEqual } from 'node:crypto'
import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import { z } from 'zod'
import { env } from '../config/env'
import { HttpError, badRequest } from '../lib/errors'
import { normalizeIndianMobile } from '../lib/phone'
import { selfUser } from '../lib/serialize'
import { signToken } from '../middleware/auth'
import { body } from '../middleware/validate'
import { Otp, User } from '../models'
import { providers } from '../providers'

const OTP_TTL_MS = 5 * 60_000
const OTP_RESEND_MS = 30_000
const OTP_MAX_PER_HOUR = 5
const OTP_MAX_ATTEMPTS = 5

const phoneField = z.string().transform((v, ctx) => normalizeIndianMobile(v) ?? (ctx.addIssue({ code: 'custom', message: 'Enter a valid 10-digit Indian mobile number' }), z.NEVER))

// The code is stored hashed with the server secret, so a database leak does not reveal live codes.
const hashCode = (phone: string, code: string) => createHash('sha256').update(`${phone}:${code}:${env.JWT_SECRET}`).digest('hex')

async function requestOtp(phone: string) {
  const hourAgo = new Date(Date.now() - 3_600_000)
  const recent = await Otp.find({ phone, createdAt: { $gt: hourAgo } }).sort({ createdAt: -1 }).lean()
  if (recent[0] && Date.now() - recent[0].createdAt.getTime() < OTP_RESEND_MS) throw new HttpError(429, 'Please wait 30 seconds before asking for a new code', 'otp_too_soon')
  if (recent.length >= OTP_MAX_PER_HOUR) throw new HttpError(429, 'Too many codes requested. Try again in an hour', 'otp_limit')

  const code = env.DEMO_OTP ?? String(randomInt(0, 1_000_000)).padStart(6, '0')
  await Otp.create({ phone, codeHash: hashCode(phone, code), expiresAt: new Date(Date.now() + OTP_TTL_MS) })
  await providers.sms.sendOtp(phone, code)
}

async function verifyOtp(phone: string, code: string) {
  const otp = await Otp.findOne({ phone, expiresAt: { $gt: new Date() } }).sort({ createdAt: -1 })
  if (!otp) throw badRequest('Code expired. Ask for a new one', 'otp_expired')
  if (otp.attempts >= OTP_MAX_ATTEMPTS) throw new HttpError(429, 'Too many wrong attempts. Ask for a new code', 'otp_locked')

  const ok = timingSafeEqual(Buffer.from(otp.codeHash), Buffer.from(hashCode(phone, code)))
  if (!ok) {
    await Otp.updateOne({ _id: otp._id }, { $inc: { attempts: 1 } })
    throw badRequest('Wrong code', 'otp_wrong')
  }
  await Otp.deleteMany({ phone })

  // First successful login creates the account; name and city are filled in with PATCH /me.
  const existing = await User.findOne({ phone })
  const user = existing ?? (await User.create({ phone }))
  return { token: signToken(user.id), user: selfUser(user), isNew: !existing }
}

// Per-IP cap on top of the per-phone limits, against someone cycling through phone numbers.
const otpLimiter = rateLimit({ windowMs: 15 * 60_000, limit: 20, standardHeaders: 'draft-8', legacyHeaders: false, skip: () => env.NODE_ENV === 'test' })

export const authRouter = Router()

authRouter.post('/otp', otpLimiter, body(z.object({ phone: phoneField })), async (req, res) => {
  await requestOtp(req.body.phone)
  res.status(202).json({ sent: true, expiresInSec: OTP_TTL_MS / 1000 })
})

authRouter.post('/verify', otpLimiter, body(z.object({ phone: phoneField, code: z.string().regex(/^\d{6}$/, 'Code is 6 digits') })), async (req, res) => {
  res.json(await verifyOtp(req.body.phone, req.body.code))
})
