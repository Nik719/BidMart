import { randomBytes } from 'node:crypto'
import { logger } from '../lib/logger'
import type { KycProvider, PaymentGateway, SmsSender } from './types'

const ref = (prefix: string) => `${prefix}_mock_${randomBytes(6).toString('hex')}`

/** Simulated gateway: every charge is captured, every refund and payout succeeds. */
export class MockPaymentGateway implements PaymentGateway {
  readonly name = 'mock'
  async charge(req: Parameters<PaymentGateway['charge']>[0]) {
    logger.debug({ amount: req.amount, purpose: req.purpose, reference: req.reference }, 'mock charge')
    // The prototype's "fail" test method lets the front end exercise a declined payment.
    return { ref: ref('pay'), status: req.method === 'fail' ? ('failed' as const) : ('captured' as const) }
  }
  async refund(paymentRef: string, amount: number) {
    logger.debug({ paymentRef, amount }, 'mock refund')
    return { ref: ref('rfnd') }
  }
  async payout(input: Parameters<PaymentGateway['payout']>[0]) {
    logger.debug({ userId: input.userId, amount: input.amount }, 'mock payout')
    return { ref: ref('pout') }
  }
}

/** Logs instead of sending. In development the OTP is printed so you can sign in without a phone. */
export class MockSmsSender implements SmsSender {
  readonly name = 'mock'
  readonly sent: { phone: string; code: string }[] = [] // read by tests
  async sendOtp(phone: string, code: string) {
    this.sent.push({ phone, code })
    if (process.env.NODE_ENV === 'development') logger.info(`[mock sms] OTP for ...${phone.slice(-4)}: ${code}`)
  }
}

export class MockKycProvider implements KycProvider {
  readonly name = 'mock'
  async start() {
    return { ref: ref('kyc'), status: 'verified' as const }
  }
}
