// Interfaces for the outside services BidMart depends on. Only mock implementations exist today;
// a real provider (e.g. Razorpay Route, MSG91, a KYC partner) implements the same interface and is
// selected by env in providers/index.ts, with no change to the services that call it.

export interface ChargeRequest {
  amount: number // rupees; > 0
  method: string // 'upi' | 'card' | 'netbanking' | 'rupay_credit_upi' ...
  purpose: 'order' | 'listing_deposit'
  reference: string // our id, used as the gateway's receipt / idempotency key
}

export interface ChargeResult {
  ref: string // gateway payment id
  status: 'captured' | 'failed'
}

export interface PaymentGateway {
  readonly name: string
  /** Takes the buyer's money and holds it with the gateway until we settle or refund. */
  charge(req: ChargeRequest): Promise<ChargeResult>
  /** Refunds part or all of a captured payment to its original method. */
  refund(paymentRef: string, amount: number, reason: string): Promise<{ ref: string }>
  /** Pays a seller out of held funds (marketplace split / route transfer). */
  payout(input: { userId: string; amount: number; reference: string }): Promise<{ ref: string }>
}

export interface SmsSender {
  readonly name: string
  sendOtp(phone: string, code: string): Promise<void>
}

export interface KycProvider {
  readonly name: string
  /** Starts a check. The mock verifies at once; a real provider returns 'pending' and calls a webhook. */
  start(userId: string): Promise<{ ref: string; status: 'pending' | 'verified' | 'rejected' }>
}

export interface FileStorage {
  readonly name: string
  /** Stores the bytes under `key` (e.g. photos/<userId>/<random>.jpg) and returns the public URL. */
  put(key: string, data: Buffer, contentType: string): Promise<{ url: string }>
  /** True when `url` is a file this storage serves under `prefix` (used to accept only our own photo URLs). */
  owns(url: string, prefix: string): boolean
}
