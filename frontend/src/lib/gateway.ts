// Pays for an order or a listing deposit through the payment gateway the API is configured with:
//   1. the API opens a checkout and says which gateway (Razorpay, or the mock in development);
//   2. the buyer pays in Razorpay's own window (UPI, cards, netbanking) — card and UPI details never touch BidMart;
//   3. the API verifies the signed result and creates the order or listing.
import { ApiError, api } from './api'
import type { CheckoutRequest, GatewayCheckout, PaymentIntent, PaymentProof } from './api'

const RAZORPAY_SCRIPT = 'https://checkout.razorpay.com/v1/checkout.js'

interface RazorpayResponse {
  razorpay_payment_id: string
  razorpay_order_id: string
  razorpay_signature: string
}
type RazorpayCtor = new (options: Record<string, unknown>) => { open(): void; on(event: string, fn: (r: { error?: { description?: string } }) => void): void }

let scriptLoad: Promise<RazorpayCtor> | undefined

function loadRazorpay(): Promise<RazorpayCtor> {
  const w = window as unknown as { Razorpay?: RazorpayCtor }
  if (w.Razorpay) return Promise.resolve(w.Razorpay)
  scriptLoad ??= new Promise((resolve, reject) => {
    const s = document.createElement('script')
    s.src = RAZORPAY_SCRIPT
    s.async = true
    s.onload = () => (w.Razorpay ? resolve(w.Razorpay) : reject(new Error('Payment window failed to load')))
    s.onerror = () => {
      scriptLoad = undefined
      reject(new Error('Could not reach the payment gateway. Check your connection and try again.'))
    }
    document.head.appendChild(s)
  })
  return scriptLoad
}

/** The checkout's preferred method, as Razorpay names it. RuPay credit cards are paid through UPI. */
const razorpayMethod = (m: string) => (m === 'rupay_credit_upi' ? 'upi' : ['upi', 'card', 'netbanking'].includes(m) ? m : undefined)

async function payInRazorpay(c: Extract<GatewayCheckout, { provider: 'razorpay' }>, method: string): Promise<PaymentProof> {
  const Razorpay = await loadRazorpay()
  return new Promise((resolve, reject) => {
    const pref = razorpayMethod(method)
    const rzp = new Razorpay({
      ...c,
      prefill: { ...c.prefill, ...(pref ? { method: pref } : {}) },
      theme: { color: '#0f766e' },
      handler: (r: RazorpayResponse) => resolve({ orderRef: r.razorpay_order_id, paymentRef: r.razorpay_payment_id, signature: r.razorpay_signature }),
      modal: { ondismiss: () => reject(new ApiError(0, 'Payment cancelled. You have not been charged.', 'payment_cancelled')), confirm_close: true },
    })
    // A failed attempt keeps the window open so the buyer can try another method; nothing to do here.
    rzp.on('payment.failed', () => undefined)
    rzp.open()
  })
}

/** Development gateway: approves at once. The method "fail" simulates a declined payment. */
function payInMock(c: Extract<GatewayCheckout, { provider: 'mock' }>, method: string): PaymentProof {
  const paymentRef = `pay_mock_${method === 'fail' ? 'fail_' : ''}${Math.random().toString(36).slice(2, 10)}`
  return { orderRef: c.orderId, paymentRef, signature: `mock:${c.orderId}|${paymentRef}` }
}

const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms))

/**
 * Runs the whole payment and resolves once the order or listing exists. Throws ApiError with code
 * 'payment_cancelled' if the buyer closes the window, or the API's error (e.g. 'refunded' when the item
 * sold to someone else meanwhile).
 */
export async function payWithGateway(req: CheckoutRequest, method: string): Promise<PaymentIntent> {
  const intent = await api.checkout(req)
  const proof = intent.checkout.provider === 'razorpay' ? await payInRazorpay(intent.checkout, method) : payInMock(intent.checkout, method)
  let result = await api.confirmPayment(intent.id, proof)
  // The order is being written (usually by the gateway's webhook): wait for it.
  for (let i = 0; result.status === 'paid' && i < 20; i++) {
    await sleep(1500)
    result = await api.payment(intent.id)
  }
  if (result.status === 'refunded') throw new ApiError(409, `${result.error ?? 'Could not complete'}. Your payment has been refunded in full.`, 'refunded')
  if (result.status !== 'fulfilled') throw new ApiError(202, 'Payment received. Your order is being confirmed; check Orders in a minute.', 'payment_processing')
  return result
}
