// Required env (PAYMENTS_PROVIDER=razorpay): RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET.
// Optional: RAZORPAYX_ACCOUNT_NUMBER (seller payouts through RazorpayX). Test-mode keys (rzp_test_...) use
// Razorpay's sandbox; nothing else changes between test and live.
import { createHmac, timingSafeEqual } from 'node:crypto'
import { basicAuth, jsonRequest } from './http'
import type { PaymentEvent, PaymentGateway, PaymentProof, PayoutDetails } from './types'

const API = 'https://api.razorpay.com/v1'
const paise = (rupees: number) => Math.round(rupees * 100)

export interface RazorpayConfig {
  keyId: string
  keySecret: string
  webhookSecret: string
  /** RazorpayX current account number that payouts are sent from. Without it, payouts fail and stay pending for ops. */
  payoutAccountNumber?: string
  brandName?: string
}

type RzpPayment = { id: string; order_id: string; amount: number; currency: string; status: 'created' | 'authorized' | 'captured' | 'refunded' | 'failed' }

function hmacHex(secret: string, data: string | Buffer) {
  return createHmac('sha256', secret).update(data).digest('hex')
}

function safeEqual(a: string, b: string) {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

const header = (h: Record<string, string | string[] | undefined>, name: string) => {
  const v = h[name]
  return Array.isArray(v) ? v[0] : v
}

export class RazorpayGateway implements PaymentGateway {
  readonly name = 'razorpay'
  constructor(private readonly cfg: RazorpayConfig) {}

  private call<T>(path: string, body?: unknown, extraHeaders: Record<string, string> = {}) {
    return jsonRequest<T>('razorpay', `${API}${path}`, { body, headers: { Authorization: basicAuth(this.cfg.keyId, this.cfg.keySecret), ...extraHeaders } })
  }

  async createOrder(req: Parameters<PaymentGateway['createOrder']>[0]) {
    const order = await this.call<{ id: string; amount: number }>('/orders', {
      amount: paise(req.amount),
      currency: 'INR',
      receipt: `${req.purpose === 'order' ? 'ord' : 'dep'}_${req.reference}`.slice(0, 40),
      notes: { purpose: req.purpose, reference: req.reference },
    })
    // Everything here is safe to send to the browser: the key id is public, the secret never leaves the server.
    return {
      ref: order.id,
      checkout: {
        provider: 'razorpay',
        key: this.cfg.keyId,
        order_id: order.id,
        amount: order.amount,
        currency: 'INR',
        name: this.cfg.brandName ?? 'BidMart',
        description: req.purpose === 'order' ? 'Order payment (held until delivery)' : 'Extra listing deposit',
        prefill: { contact: `+${req.customer.phone}`, ...(req.customer.name ? { name: req.customer.name } : {}) },
      },
    }
  }

  async verifyPayment(proof: PaymentProof, amount: number) {
    // Razorpay signs "<order_id>|<payment_id>" with the key secret.
    if (!safeEqual(hmacHex(this.cfg.keySecret, `${proof.orderRef}|${proof.paymentRef}`), proof.signature)) throw new Error('Invalid payment signature')
    let p = await this.call<RzpPayment>(`/payments/${encodeURIComponent(proof.paymentRef)}`)
    if (p.order_id !== proof.orderRef || p.amount !== paise(amount) || p.currency !== 'INR') return { ref: p.id, status: 'failed' as const }
    // Accounts set to manual capture leave payments 'authorized'; capture so the money is really held.
    if (p.status === 'authorized') p = await this.call<RzpPayment>(`/payments/${encodeURIComponent(p.id)}/capture`, { amount: p.amount, currency: 'INR' })
    return { ref: p.id, status: p.status === 'captured' ? ('captured' as const) : ('failed' as const) }
  }

  parseWebhook(rawBody: Buffer, headers: Record<string, string | string[] | undefined>): PaymentEvent {
    const sig = header(headers, 'x-razorpay-signature')
    if (!sig || !safeEqual(hmacHex(this.cfg.webhookSecret, rawBody), sig)) throw new Error('Invalid webhook signature')
    const body = JSON.parse(rawBody.toString('utf8')) as { event: string; payload: Record<string, { entity: Record<string, any> }> }
    // Razorpay may deliver the same event more than once; the id lets the handler ignore repeats.
    const id = header(headers, 'x-razorpay-event-id') ?? `${body.event}:${hmacHex('id', rawBody).slice(0, 24)}`
    const pay = body.payload.payment?.entity
    switch (body.event) {
      case 'payment.captured':
        return { type: 'payment.captured', id, orderRef: pay!.order_id, paymentRef: pay!.id, amount: pay!.amount / 100 }
      case 'payment.failed':
        return { type: 'payment.failed', id, orderRef: pay!.order_id, paymentRef: pay!.id, reason: pay!.error_description }
      case 'refund.processed':
      case 'refund.failed': {
        const r = body.payload.refund!.entity
        return { type: body.event, id, paymentRef: r.payment_id, refundRef: r.id }
      }
      case 'payout.processed':
      case 'payout.reversed':
      case 'payout.failed': {
        const p = body.payload.payout!.entity
        return { type: body.event, id, payoutRef: p.id, reference: p.reference_id, reason: p.status_details?.description ?? p.failure_reason }
      }
      default:
        return { type: 'ignored', id, event: body.event }
    }
  }

  async refund(paymentRef: string, amount: number, reason: string) {
    const r = await this.call<{ id: string }>(`/payments/${encodeURIComponent(paymentRef)}/refund`, { amount: paise(amount), speed: 'normal', notes: { reason: reason.slice(0, 250) } })
    return { ref: r.id }
  }

  async registerPayoutAccount(user: { id: string; name: string; phone: string }, details: PayoutDetails) {
    const contact = await this.call<{ id: string }>('/contacts', { name: user.name || `Seller ${user.phone.slice(-4)}`, contact: user.phone, type: 'vendor', reference_id: user.id })
    const fa = await this.call<{ id: string }>(
      '/fund_accounts',
      details.method === 'upi'
        ? { contact_id: contact.id, account_type: 'vpa', vpa: { address: details.upiId } }
        : { contact_id: contact.id, account_type: 'bank_account', bank_account: { name: details.holderName, ifsc: details.ifsc, account_number: details.accountNumber } },
    )
    return { ref: fa.id }
  }

  async payout(input: Parameters<PaymentGateway['payout']>[0]) {
    if (!this.cfg.payoutAccountNumber) throw new Error('RAZORPAYX_ACCOUNT_NUMBER is not set; seller payouts must be made by hand')
    if (!input.accountRef) throw new Error('Seller has no payout account')
    const p = await this.call<{ id: string }>(
      '/payouts',
      {
        account_number: this.cfg.payoutAccountNumber,
        fund_account_id: input.accountRef,
        amount: paise(input.amount),
        currency: 'INR',
        mode: input.method === 'upi' ? 'UPI' : 'IMPS',
        purpose: 'payout',
        queue_if_low_balance: true,
        reference_id: input.reference.slice(0, 40),
        narration: 'BidMart sale payout',
      },
      // Same key on a retry returns the first payout instead of paying twice.
      { 'X-Payout-Idempotency': `payout-${input.reference}` },
    )
    return { ref: p.id }
  }
}
