import path from 'node:path'
import { env, publicUrl } from '../config/env'
import { LocalDiskStorage } from './localDisk'
import { MockKycProvider, MockPaymentGateway, MockSmsSender } from './mock'
import type { FileStorage, KycProvider, PaymentGateway, SmsSender } from './types'

export type { FileStorage, KycProvider, PaymentGateway, SmsSender } from './types'

interface Providers {
  payments: PaymentGateway
  sms: SmsSender
  kyc: KycProvider
  storage: FileStorage
}

function build(): Providers {
  // Only 'mock' exists today; env validation rejects any other value until a real adapter is added here.
  const storage = new LocalDiskStorage(path.resolve(env.UPLOAD_DIR), publicUrl)
  switch (env.PAYMENTS_PROVIDER) {
    case 'mock':
      return { payments: new MockPaymentGateway(), sms: new MockSmsSender(), kyc: new MockKycProvider(), storage }
  }
}

export const providers: Providers = build()

/** Tests swap in their own fakes. */
export function setProviders(p: Partial<Providers>): void {
  Object.assign(providers, p)
}
