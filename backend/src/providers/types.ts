// Interfaces for the outside services BidMart depends on. Each has a mock (development and tests) and a
// real adapter for India, chosen by env in providers/index.ts with no change to the code that calls it:
//   payments  mock | razorpay  (Razorpay Checkout for UPI/cards/netbanking, RazorpayX for seller payouts)
//   sms       mock | msg91     (DLT-registered OTP template sent through an MSG91 Flow)
//   kyc       mock | cashfree  (Aadhaar through DigiLocker, Cashfree Secure ID)
//   storage   local | s3       (any S3-compatible bucket: AWS S3, Cloudflare R2, DigitalOcean Spaces)

export type PaymentPurpose = 'order' | 'listing_deposit'

export interface ChargeRequest {
  amount: number // rupees; > 0
  method: string // 'upi' | 'card' | 'netbanking' | 'rupay_credit_upi' ...
  purpose: PaymentPurpose
  reference: string // our id, used as the gateway's receipt / idempotency key
}

export interface ChargeResult {
  ref: string // gateway payment id
  status: 'captured' | 'failed'
}

/** What the gateway hands the browser so it can open its checkout for one payment. */
export interface GatewayOrder {
  ref: string // gateway order id, e.g. order_Nx...
  checkout: Record<string, unknown>
}

/** Proof of payment that the browser gets back from the gateway's checkout. */
export interface PaymentProof {
  orderRef: string
  paymentRef: string
  signature: string
}

/** A verified webhook from the payment gateway, reduced to what BidMart acts on. */
export type PaymentEvent =
  | { type: 'payment.captured'; id: string; orderRef: string; paymentRef: string; amount: number }
  | { type: 'payment.failed'; id: string; orderRef: string; paymentRef: string; reason?: string }
  | { type: 'refund.processed' | 'refund.failed'; id: string; paymentRef: string; refundRef: string }
  | { type: 'payout.processed' | 'payout.reversed' | 'payout.failed'; id: string; payoutRef: string; reference?: string; reason?: string }
  | { type: 'ignored'; id: string; event: string }

export type PayoutDetails = { method: 'upi'; upiId: string } | { method: 'bank'; accountNumber: string; ifsc: string; holderName: string }

export interface PaymentGateway {
  readonly name: string
  /**
   * Charges on the server with no customer step. Only the mock can do this; a real gateway needs the
   * buyer to approve the payment in its checkout, so callers use createOrder + verifyPayment instead.
   */
  charge?(req: ChargeRequest): Promise<ChargeResult>
  /** Opens a payment for `amount` rupees that the buyer completes in the gateway's checkout. */
  createOrder(req: { amount: number; purpose: PaymentPurpose; reference: string; customer: { name?: string; phone: string } }): Promise<GatewayOrder>
  /**
   * Checks the browser's proof (signature) and that the gateway really holds `amount` for that order,
   * capturing it if it is only authorised. Returns 'failed' when the payment did not go through.
   */
  verifyPayment(proof: PaymentProof, amount: number): Promise<ChargeResult>
  /** Verifies a webhook's signature over the raw body and parses it. Throws on a bad signature. */
  parseWebhook(rawBody: Buffer, headers: Record<string, string | string[] | undefined>): PaymentEvent
  /** Refunds part or all of a captured payment to its original method. */
  refund(paymentRef: string, amount: number, reason: string): Promise<{ ref: string }>
  /** Registers a seller's bank account or UPI ID for payouts and returns the gateway's reference for it. */
  registerPayoutAccount(user: { id: string; name: string; phone: string }, details: PayoutDetails): Promise<{ ref: string }>
  /** Pays a seller. `accountRef` comes from registerPayoutAccount; `reference` makes retries idempotent. */
  payout(input: { userId: string; accountRef?: string; method?: 'upi' | 'bank'; amount: number; reference: string }): Promise<{ ref: string }>
}

export interface SmsSender {
  readonly name: string
  sendOtp(phone: string, code: string): Promise<void>
}

export type KycStatus = 'pending' | 'verified' | 'rejected'

export interface KycResult {
  ref: string
  status: KycStatus
  /** Where to send the user to finish the check (e.g. DigiLocker consent). Absent when nothing is left to do. */
  redirectUrl?: string
  /** On success: the name on the ID and the last 4 digits of the document number. Nothing else is kept. */
  name?: string
  docLast4?: string
  reason?: string
}

export interface KycProvider {
  readonly name: string
  /** Starts a check. The mock verifies at once; a real provider returns 'pending' and a redirectUrl. */
  start(user: { id: string; phone: string }, returnUrl: string): Promise<KycResult>
  /** Fetches the result of a started check. */
  check(ref: string): Promise<KycResult>
}

export interface FileStorage {
  readonly name: string
  /** Stores the bytes under `key` (e.g. photos/<userId>/<random>.jpg) and returns the public URL. */
  put(key: string, data: Buffer, contentType: string): Promise<{ url: string }>
  /** True when `url` is a file this storage serves under `prefix` (used to accept only our own photo URLs). */
  owns(url: string, prefix: string): boolean
}
