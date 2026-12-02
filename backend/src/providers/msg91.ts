// Required env (SMS_PROVIDER=msg91): MSG91_AUTH_KEY, MSG91_OTP_TEMPLATE_ID. Optional: MSG91_OTP_VAR (default "otp").
// The template must be DLT-approved, e.g. "##otp## is your BidMart login code. It expires in 5 minutes. Do not share it."
import { jsonRequest } from './http'
import type { SmsSender } from './types'

export interface Msg91Config {
  authKey: string
  templateId: string
  /** Name of the variable that holds the code in the MSG91 template (##otp## -> "otp"). */
  otpVar?: string
}

export class Msg91SmsSender implements SmsSender {
  readonly name = 'msg91'
  constructor(private readonly cfg: Msg91Config) {}

  async sendOtp(phone: string, code: string) {
    // Our own code (hashed in the Otp collection) is sent through a transactional Flow template, so
    // verification and rate limits stay in BidMart rather than in MSG91's OTP service.
    const r = await jsonRequest<{ type: string; message: string }>('msg91', 'https://control.msg91.com/api/v5/flow', {
      headers: { authkey: this.cfg.authKey },
      body: { template_id: this.cfg.templateId, short_url: '0', recipients: [{ mobiles: phone, [this.cfg.otpVar ?? 'otp']: code }] },
      timeoutMs: 10_000,
    })
    if (r?.type !== 'success') throw new Error(`msg91: ${r?.message ?? 'send failed'}`)
  }
}
