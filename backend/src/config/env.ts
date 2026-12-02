// Required env: MONGO_URL, JWT_SECRET. Optional: PORT, REDIS_URL, JWT_TTL, CORS_ORIGINS, WEB_URL,
// PAYMENTS_PROVIDER, SMS_PROVIDER, KYC_PROVIDER, STORAGE_PROVIDER, UPLOAD_DIR, PUBLIC_URL, DEMO_OTP, and each
// real provider's keys (RAZORPAY_*, MSG91_*, CASHFREE_*, S3_*), required only when that provider is chosen.
// See .env.example.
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
    // Front-end origin, used for the KYC return link. Defaults to the first CORS origin.
    WEB_URL: z.url({ protocol: /^https?$/ }).optional(),
    PAYMENTS_PROVIDER: z.enum(['mock', 'razorpay']).default('mock'),
    SMS_PROVIDER: z.enum(['mock', 'msg91']).default('mock'),
    KYC_PROVIDER: z.enum(['mock', 'cashfree']).default('mock'),
    // Where listing photos go. 'local' writes to UPLOAD_DIR and serves them at /uploads (one server only);
    // 's3' uses any S3-compatible bucket (AWS S3, Cloudflare R2, DigitalOcean Spaces).
    STORAGE_PROVIDER: z.enum(['local', 's3']).default('local'),
    UPLOAD_DIR: z.string().default('uploads'),
    // Public base URL of this API, used to build local photo URLs. Defaults to http://localhost:PORT.
    PUBLIC_URL: z.url({ protocol: /^https?$/ }).optional(),
    DEMO_OTP: z.string().regex(/^\d{6}$/).optional(),
    // Production refuses mock payments/SMS/KYC unless this is set (for a staging server that must not charge anyone).
    ALLOW_MOCK_PROVIDERS: z.enum(['true', 'false']).default('false'),

    // Razorpay (PAYMENTS_PROVIDER=razorpay). Use rzp_test_ keys for the sandbox.
    RAZORPAY_KEY_ID: z.string().regex(/^rzp_(test|live)_\w+$/, 'must look like rzp_test_... or rzp_live_...').optional(),
    RAZORPAY_KEY_SECRET: z.string().min(8).optional(),
    RAZORPAY_WEBHOOK_SECRET: z.string().min(8).optional(),
    // RazorpayX current account that seller payouts are sent from. Without it payouts wait for ops.
    RAZORPAYX_ACCOUNT_NUMBER: z.string().regex(/^\d{9,20}$/).optional(),

    // MSG91 (SMS_PROVIDER=msg91): a DLT-approved OTP template with a ##otp## variable.
    MSG91_AUTH_KEY: z.string().min(8).optional(),
    MSG91_OTP_TEMPLATE_ID: z.string().min(4).optional(),
    MSG91_OTP_VAR: z.string().regex(/^\w+$/).default('otp'),

    // Cashfree Secure ID (KYC_PROVIDER=cashfree): Aadhaar through DigiLocker.
    CASHFREE_CLIENT_ID: z.string().min(4).optional(),
    CASHFREE_CLIENT_SECRET: z.string().min(8).optional(),
    CASHFREE_ENV: z.enum(['sandbox', 'production']).default('sandbox'),

    // S3-compatible photo storage (STORAGE_PROVIDER=s3).
    S3_BUCKET: z.string().min(3).optional(),
    S3_REGION: z.string().optional(),
    S3_ENDPOINT: z.url({ protocol: /^https?$/ }).optional(),
    S3_ACCESS_KEY_ID: z.string().optional(),
    S3_SECRET_ACCESS_KEY: z.string().optional(),
    S3_PUBLIC_URL: z.url({ protocol: /^https?$/ }).optional(),
  })
  .superRefine((env, ctx) => {
    // Fail fast instead of shipping a guessable secret or a fixed OTP to production.
    if (env.NODE_ENV === 'production' && env.JWT_SECRET.length < 32)
      ctx.addIssue({ code: 'custom', path: ['JWT_SECRET'], message: 'must be at least 32 characters in production' })
    if (env.NODE_ENV === 'production' && env.DEMO_OTP)
      ctx.addIssue({ code: 'custom', path: ['DEMO_OTP'], message: 'must not be set in production' })
    // A fixed code sent by real SMS would let anyone sign in as anyone.
    if (env.DEMO_OTP && env.SMS_PROVIDER !== 'mock') ctx.addIssue({ code: 'custom', path: ['DEMO_OTP'], message: 'only works with SMS_PROVIDER=mock; remove it' })
    if (env.NODE_ENV === 'production' && env.ALLOW_MOCK_PROVIDERS !== 'true')
      for (const k of ['PAYMENTS_PROVIDER', 'SMS_PROVIDER', 'KYC_PROVIDER'] as const)
        if (env[k] === 'mock') ctx.addIssue({ code: 'custom', path: [k], message: 'is mock in production; choose a real provider or set ALLOW_MOCK_PROVIDERS=true' })

    // Each real provider needs its keys; say exactly which are missing at startup rather than at the first payment.
    const need = (when: boolean, keys: (keyof typeof env)[]) => {
      if (when) for (const k of keys) if (!env[k]) ctx.addIssue({ code: 'custom', path: [k], message: 'is required for the chosen provider' })
    }
    need(env.PAYMENTS_PROVIDER === 'razorpay', ['RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET', 'RAZORPAY_WEBHOOK_SECRET'])
    need(env.SMS_PROVIDER === 'msg91', ['MSG91_AUTH_KEY', 'MSG91_OTP_TEMPLATE_ID'])
    need(env.KYC_PROVIDER === 'cashfree', ['CASHFREE_CLIENT_ID', 'CASHFREE_CLIENT_SECRET'])
    need(env.STORAGE_PROVIDER === 's3', ['S3_BUCKET', 'S3_PUBLIC_URL'])
    if (env.NODE_ENV === 'production' && env.RAZORPAY_KEY_ID?.startsWith('rzp_test_') && env.ALLOW_MOCK_PROVIDERS !== 'true')
      ctx.addIssue({ code: 'custom', path: ['RAZORPAY_KEY_ID'], message: 'is a test key in production; use rzp_live_ keys or set ALLOW_MOCK_PROVIDERS=true for staging' })
  })

export type Env = z.infer<typeof schema>

/** Validates an environment. Exported so tests can check the rules without touching process.env. */
export function parseEnv(source: Record<string, string | undefined>): Env {
  const parsed = schema.safeParse(source)
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')
    throw new Error(`Invalid environment: ${issues}`)
  }
  return parsed.data
}

export const env = parseEnv(process.env)
export const isProd = env.NODE_ENV === 'production'
export const publicUrl = (env.PUBLIC_URL ?? `http://localhost:${env.PORT}`).replace(/\/$/, '')
export const corsOrigins = env.CORS_ORIGINS.split(',').map((o) => o.trim()).filter(Boolean)
export const webUrl = (env.WEB_URL ?? corsOrigins[0] ?? 'http://localhost:5173').replace(/\/$/, '')
