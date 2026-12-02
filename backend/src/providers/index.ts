import path from 'node:path'
import { env, publicUrl } from '../config/env'
import { CashfreeKycProvider } from './cashfree'
import { LocalDiskStorage } from './localDisk'
import { MockKycProvider, MockPaymentGateway, MockSmsSender } from './mock'
import { Msg91SmsSender } from './msg91'
import { RazorpayGateway } from './razorpay'
import { S3Storage } from './s3'
import type { FileStorage, KycProvider, PaymentGateway, SmsSender } from './types'

export type { FileStorage, KycProvider, PaymentGateway, SmsSender } from './types'

interface Providers {
  payments: PaymentGateway
  sms: SmsSender
  kyc: KycProvider
  storage: FileStorage
}

// Env validation (config/env.ts) has already checked that each chosen provider has its keys, hence the `!`.
function build(): Providers {
  const payments =
    env.PAYMENTS_PROVIDER === 'razorpay'
      ? new RazorpayGateway({ keyId: env.RAZORPAY_KEY_ID!, keySecret: env.RAZORPAY_KEY_SECRET!, webhookSecret: env.RAZORPAY_WEBHOOK_SECRET!, payoutAccountNumber: env.RAZORPAYX_ACCOUNT_NUMBER })
      : new MockPaymentGateway()
  const sms = env.SMS_PROVIDER === 'msg91' ? new Msg91SmsSender({ authKey: env.MSG91_AUTH_KEY!, templateId: env.MSG91_OTP_TEMPLATE_ID!, otpVar: env.MSG91_OTP_VAR }) : new MockSmsSender()
  const kyc = env.KYC_PROVIDER === 'cashfree' ? new CashfreeKycProvider({ clientId: env.CASHFREE_CLIENT_ID!, clientSecret: env.CASHFREE_CLIENT_SECRET!, env: env.CASHFREE_ENV }) : new MockKycProvider()
  const storage =
    env.STORAGE_PROVIDER === 's3'
      ? new S3Storage({ bucket: env.S3_BUCKET!, publicUrl: env.S3_PUBLIC_URL!, region: env.S3_REGION, endpoint: env.S3_ENDPOINT, accessKeyId: env.S3_ACCESS_KEY_ID, secretAccessKey: env.S3_SECRET_ACCESS_KEY })
      : new LocalDiskStorage(path.resolve(env.UPLOAD_DIR), publicUrl)
  return { payments, sms, kyc, storage }
}

export const providers: Providers = build()

/** Tests swap in their own fakes. */
export function setProviders(p: Partial<Providers>): void {
  Object.assign(providers, p)
}
