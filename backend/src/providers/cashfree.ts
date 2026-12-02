// Required env (KYC_PROVIDER=cashfree): CASHFREE_CLIENT_ID, CASHFREE_CLIENT_SECRET. Optional: CASHFREE_ENV
// (sandbox | production, default sandbox). Uses Cashfree Secure ID's DigiLocker flow: the seller signs in to
// DigiLocker and consents to share their Aadhaar, so BidMart never sees or stores the full Aadhaar number.
import { jsonRequest } from './http'
import type { KycProvider, KycResult } from './types'

export interface CashfreeConfig {
  clientId: string
  clientSecret: string
  env: 'sandbox' | 'production'
}

type DigilockerStatus = { status?: 'PENDING' | 'AUTHENTICATED' | 'EXPIRED' | 'CONSENT_DENIED'; user_details?: { name?: string } }
type AadhaarDoc = { status?: 'SUCCESS' | 'AADHAAR_NOT_LINKED' | string; name?: string; uid?: string; message?: string; code?: string }

export class CashfreeKycProvider implements KycProvider {
  readonly name = 'cashfree'
  constructor(private readonly cfg: CashfreeConfig) {}

  private get base() {
    return this.cfg.env === 'production' ? 'https://api.cashfree.com/verification' : 'https://sandbox.cashfree.com/verification'
  }

  private call<T>(path: string, body?: unknown) {
    return jsonRequest<T>('cashfree', `${this.base}${path}`, { body, headers: { 'x-client-id': this.cfg.clientId, 'x-client-secret': this.cfg.clientSecret } })
  }

  async start(user: { id: string; phone: string }, returnUrl: string): Promise<KycResult> {
    // A fresh id per attempt: Cashfree rejects a reused verification_id, and a seller may retry after the
    // 10-minute DigiLocker link expires.
    const verificationId = `bm_${user.id}_${Date.now().toString(36)}`
    const r = await this.call<{ url: string; status: string }>('/digilocker', {
      verification_id: verificationId,
      document_requested: ['AADHAAR'],
      redirect_url: returnUrl,
      user_flow: 'signup',
      purpose: 'Seller ID verification',
      company_name: 'BidMart',
    })
    return { ref: verificationId, status: 'pending', redirectUrl: r.url }
  }

  async check(ref: string): Promise<KycResult> {
    const q = `verification_id=${encodeURIComponent(ref)}`
    const s = await this.call<DigilockerStatus>(`/digilocker?${q}`)
    if (s.status === 'EXPIRED') return { ref, status: 'rejected', reason: 'The DigiLocker link expired. Start again.' }
    if (s.status === 'CONSENT_DENIED') return { ref, status: 'rejected', reason: 'Consent was not given in DigiLocker.' }
    if (s.status !== 'AUTHENTICATED') return { ref, status: 'pending' }

    // 202 "validation_pending" comes back without a status: still pending.
    const doc = await this.call<AadhaarDoc>(`/digilocker/document/AADHAAR?${q}`)
    if (doc.status === 'SUCCESS') return { ref, status: 'verified', name: doc.name ?? s.user_details?.name, docLast4: doc.uid?.replace(/\D/g, '').slice(-4) || undefined }
    if (doc.status === 'AADHAAR_NOT_LINKED') return { ref, status: 'rejected', reason: 'No Aadhaar is linked to this DigiLocker account.' }
    return { ref, status: 'pending' }
  }
}
