import { randomBytes } from 'node:crypto'
import { logger } from '../lib/logger'
import type { ChargeRequest, KycProvider, PaymentEvent, PaymentGateway, PaymentProof, SmsSender } from './types'

const ref = (prefix: string) => `${prefix}_mock_${randomBytes(6).toString('hex')}`

/** The signature the mock checkout returns for a payment; the web app's mock checkout builds the same string. */
export const mockSignature = (orderRef: string, paymentRef: string) => `mock:${orderRef}|${paymentRef}`

/**
 * Simulated gateway: every charge is captured, every refund and payout succeeds. It supports both the
 * server-side `charge` (used by tests and the API's direct order route) and the same two-step checkout
 * as Razorpay, so the web app exercises the real flow in development.
 */
export class MockPaymentGateway implements PaymentGateway {
  readonly name = 'mock'
  private readonly orders = new Map<string, number>()

  async charge(req: ChargeRequest) {
    logger.debug({ amount: req.amount, purpose: req.purpose, reference: req.reference }, 'mock charge')
    // The prototype's "fail" test method lets the front end exercise a declined payment.
    return { ref: ref('pay'), status: req.method === 'fail' ? ('failed' as const) : ('captured' as const) }
  }

  async createOrder(req: Parameters<PaymentGateway['createOrder']>[0]) {
    const id = ref('order')
    this.orders.set(id, req.amount)
    return { ref: id, checkout: { provider: 'mock', orderId: id, amount: req.amount } }
  }

  async verifyPayment(proof: PaymentProof, amount: number) {
    if (proof.signature !== mockSignature(proof.orderRef, proof.paymentRef)) throw new Error('Invalid payment signature')
    const held = this.orders.get(proof.orderRef)
    // A restarted dev server forgets its orders; accept those rather than strand a test payment.
    if (held !== undefined && held !== amount) return { ref: proof.paymentRef, status: 'failed' as const }
    return { ref: proof.paymentRef, status: proof.paymentRef.includes('fail') ? ('failed' as const) : ('captured' as const) }
  }

  /** Mock webhooks carry the already-normalised event as JSON. Only used by tests and local tools. */
  parseWebhook(rawBody: Buffer, headers: Record<string, string | string[] | undefined>): PaymentEvent {
    if (headers['x-mock-webhook'] !== 'ok') throw new Error('Invalid webhook signature')
    return JSON.parse(rawBody.toString('utf8')) as PaymentEvent
  }

  async refund(paymentRef: string, amount: number) {
    logger.debug({ paymentRef, amount }, 'mock refund')
    return { ref: ref('rfnd') }
  }

  async registerPayoutAccount() {
    return { ref: ref('fa') }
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
    return { ref: ref('kyc'), status: 'verified' as const, name: 'Test User', docLast4: '0000' }
  }
  async check(kycRef: string) {
    return { ref: kycRef, status: 'verified' as const, name: 'Test User', docLast4: '0000' }
  }
}
