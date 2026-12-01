// Required env: MONGO_URL, JWT_SECRET. Optional: PORT, REDIS_URL, JWT_TTL, CORS_ORIGINS,
// PAYMENTS_PROVIDER, SMS_PROVIDER, KYC_PROVIDER, STORAGE_PROVIDER, UPLOAD_DIR, PUBLIC_URL, DEMO_OTP. See .env.example.
import { z } from 'zod'

const schema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(4000),
    MONGO_URL: z.string().min(1),
    REDIS_URL: z.string().optional(),
    JWT_SECRET: z.string().min(16),
    JWT_TTL: z.string().default('7d'),
    CORS_ORIGINS: z.string().default('http://localhost:5173'),
    PAYMENTS_PROVIDER: z.enum(['mock']).default('mock'),
    SMS_PROVIDER: z.enum(['mock']).default('mock'),
    KYC_PROVIDER: z.enum(['mock']).default('mock'),
    // Where listing photos go. 'local' writes to UPLOAD_DIR and serves them at /uploads; an object-storage
    // adapter (S3, R2, GCS) implements the same FileStorage interface for production.
    STORAGE_PROVIDER: z.enum(['local']).default('local'),
    UPLOAD_DIR: z.string().default('uploads'),
    // Public base URL of this API, used to build photo URLs. Defaults to http://localhost:PORT.
    PUBLIC_URL: z.url({ protocol: /^https?$/ }).optional(),
    DEMO_OTP: z.string().regex(/^\d{6}$/).optional(),
  })
  .superRefine((env, ctx) => {
    // Fail fast instead of shipping a guessable secret or a fixed OTP to production.
    if (env.NODE_ENV === 'production' && env.JWT_SECRET.length < 32)
      ctx.addIssue({ code: 'custom', path: ['JWT_SECRET'], message: 'must be at least 32 characters in production' })
    if (env.NODE_ENV === 'production' && env.DEMO_OTP)
      ctx.addIssue({ code: 'custom', path: ['DEMO_OTP'], message: 'must not be set in production' })
  })

export type Env = z.infer<typeof schema>

function load(): Env {
  const parsed = schema.safeParse(process.env)
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')
    throw new Error(`Invalid environment: ${issues}`)
  }
  return parsed.data
}

export const env = load()
export const isProd = env.NODE_ENV === 'production'
export const publicUrl = (env.PUBLIC_URL ?? `http://localhost:${env.PORT}`).replace(/\/$/, '')
export const corsOrigins = env.CORS_ORIGINS.split(',').map((o) => o.trim()).filter(Boolean)
