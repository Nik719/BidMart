// Real provider adapters, with the network replaced by a fake fetch. Checks the requests we send and how
// we read the replies, so a wiring mistake shows up here rather than with the first real customer.
import { createHmac } from 'node:crypto'
import { S3Client } from '@aws-sdk/client-s3'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { parseEnv } from '../src/config/env'
import { CashfreeKycProvider } from '../src/providers/cashfree'
import { Msg91SmsSender } from '../src/providers/msg91'
import { RazorpayGateway } from '../src/providers/razorpay'
import { S3Storage } from '../src/providers/s3'

type Call = { url: string; method: string; headers: Record<string, string>; body: any }

/** Replaces fetch with a router of canned replies and records every request. */
function fakeFetch(routes: Record<string, (c: Call) => [number, unknown]>) {
  const calls: Call[] = []
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    const call: Call = { url, method: init.method ?? 'GET', headers: init.headers as Record<string, string>, body: init.body ? JSON.parse(String(init.body)) : undefined }
    calls.push(call)
    const key = Object.keys(routes).find((k) => `${call.method} ${url}`.startsWith(k))
    if (!key) throw new Error(`unexpected request ${call.method} ${url}`)
    const [status, reply] = routes[key]!(call)
    return new Response(JSON.stringify(reply), { status, headers: { 'Content-Type': 'application/json' } })
  })
  return calls
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const RZP = 'https://api.razorpay.com/v1'
const cfg = { keyId: 'rzp_test_abc123', keySecret: 'key-secret-123', webhookSecret: 'hook-secret-123', payoutAccountNumber: '2323230000000000' }
const sign = (secret: string, data: string) => createHmac('sha256', secret).update(data).digest('hex')

describe('Razorpay', () => {
  const rzp = new RazorpayGateway(cfg)

  it('creates an order in paise and returns only public checkout fields', async () => {
    const calls = fakeFetch({ [`POST ${RZP}/orders`]: () => [200, { id: 'order_1', amount: 1059900 }] })
    const o = await rzp.createOrder({ amount: 10599, purpose: 'order', reference: '65f000000000000000000001', customer: { phone: '919876543210', name: 'Asha' } })
    expect(calls[0]!.body).toMatchObject({ amount: 1059900, currency: 'INR', receipt: 'ord_65f000000000000000000001' })
    expect(calls[0]!.headers.Authorization).toBe(`Basic ${Buffer.from('rzp_test_abc123:key-secret-123').toString('base64')}`)
    expect(o).toEqual({ ref: 'order_1', checkout: expect.objectContaining({ key: 'rzp_test_abc123', order_id: 'order_1', amount: 1059900, prefill: { contact: '+919876543210', name: 'Asha' } }) })
    expect(JSON.stringify(o)).not.toContain('key-secret-123')
  })

  it('verifies the checkout signature and the amount the gateway holds', async () => {
    fakeFetch({ [`GET ${RZP}/payments/pay_1`]: () => [200, { id: 'pay_1', order_id: 'order_1', amount: 1059900, currency: 'INR', status: 'captured' }] })
    const good = { orderRef: 'order_1', paymentRef: 'pay_1', signature: sign(cfg.keySecret, 'order_1|pay_1') }
    expect(await rzp.verifyPayment(good, 10599)).toEqual({ ref: 'pay_1', status: 'captured' })
    expect(await rzp.verifyPayment(good, 10600)).toEqual({ ref: 'pay_1', status: 'failed' }) // amount mismatch
    await expect(rzp.verifyPayment({ ...good, signature: sign('wrong', 'order_1|pay_1') }, 10599)).rejects.toThrow('Invalid payment signature')
    await expect(rzp.verifyPayment({ ...good, orderRef: 'order_2' }, 10599)).rejects.toThrow('Invalid payment signature')
  })

  it('captures a payment that is only authorised', async () => {
    const calls = fakeFetch({
      [`GET ${RZP}/payments/pay_2`]: () => [200, { id: 'pay_2', order_id: 'order_2', amount: 1900, currency: 'INR', status: 'authorized' }],
      [`POST ${RZP}/payments/pay_2/capture`]: () => [200, { id: 'pay_2', order_id: 'order_2', amount: 1900, currency: 'INR', status: 'captured' }],
    })
    const r = await rzp.verifyPayment({ orderRef: 'order_2', paymentRef: 'pay_2', signature: sign(cfg.keySecret, 'order_2|pay_2') }, 19)
    expect(r.status).toBe('captured')
    expect(calls[1]!.body).toEqual({ amount: 1900, currency: 'INR' })
  })

  it('checks webhook signatures over the raw body and normalises events', () => {
    const raw = Buffer.from(JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: 'pay_1', order_id: 'order_1', amount: 1059900 } } } }))
    const ev = rzp.parseWebhook(raw, { 'x-razorpay-signature': sign(cfg.webhookSecret, raw.toString()), 'x-razorpay-event-id': 'evt_1' })
    expect(ev).toEqual({ type: 'payment.captured', id: 'evt_1', orderRef: 'order_1', paymentRef: 'pay_1', amount: 10599 })
    expect(() => rzp.parseWebhook(raw, { 'x-razorpay-signature': sign('other', raw.toString()) })).toThrow('Invalid webhook signature')
    expect(() => rzp.parseWebhook(raw, {})).toThrow('Invalid webhook signature')

    const payout = Buffer.from(JSON.stringify({ event: 'payout.reversed', payload: { payout: { entity: { id: 'pout_1', reference_id: 'o1', status_details: { description: 'Bank down' } } } } }))
    expect(rzp.parseWebhook(payout, { 'x-razorpay-signature': sign(cfg.webhookSecret, payout.toString()), 'x-razorpay-event-id': 'evt_2' })).toEqual({ type: 'payout.reversed', id: 'evt_2', payoutRef: 'pout_1', reference: 'o1', reason: 'Bank down' })
  })

  it('refunds in paise', async () => {
    const calls = fakeFetch({ [`POST ${RZP}/payments/pay_1/refund`]: () => [200, { id: 'rfnd_1' }] })
    expect(await rzp.refund('pay_1', 250, 'QC failed')).toEqual({ ref: 'rfnd_1' })
    expect(calls[0]!.body).toMatchObject({ amount: 25000, notes: { reason: 'QC failed' } })
  })

  it('registers a UPI payout account and pays out idempotently through RazorpayX', async () => {
    const calls = fakeFetch({
      [`POST ${RZP}/contacts`]: () => [200, { id: 'cont_1' }],
      [`POST ${RZP}/fund_accounts`]: () => [200, { id: 'fa_1' }],
      [`POST ${RZP}/payouts`]: () => [200, { id: 'pout_1' }],
    })
    expect(await rzp.registerPayoutAccount({ id: 'u1', name: 'Ravi', phone: '919000000002' }, { method: 'upi', upiId: 'ravi@okicici' })).toEqual({ ref: 'fa_1' })
    expect(calls[1]!.body).toEqual({ contact_id: 'cont_1', account_type: 'vpa', vpa: { address: 'ravi@okicici' } })
    expect(await rzp.payout({ userId: 'u1', accountRef: 'fa_1', method: 'upi', amount: 9500, reference: 'order1' })).toEqual({ ref: 'pout_1' })
    expect(calls[2]!.body).toMatchObject({ account_number: cfg.payoutAccountNumber, fund_account_id: 'fa_1', amount: 950000, mode: 'UPI', reference_id: 'order1' })
    expect(calls[2]!.headers['X-Payout-Idempotency']).toBe('payout-order1')
  })

  it('refuses a payout without a RazorpayX account or a seller account', async () => {
    await expect(new RazorpayGateway({ ...cfg, payoutAccountNumber: undefined }).payout({ userId: 'u', accountRef: 'fa', amount: 1, reference: 'r' })).rejects.toThrow('RAZORPAYX_ACCOUNT_NUMBER')
    await expect(rzp.payout({ userId: 'u', amount: 1, reference: 'r' })).rejects.toThrow('no payout account')
  })

  it("surfaces Razorpay's error description", async () => {
    fakeFetch({ [`POST ${RZP}/orders`]: () => [400, { error: { code: 'BAD_REQUEST_ERROR', description: 'Authentication failed' } }] })
    await expect(rzp.createOrder({ amount: 1, purpose: 'order', reference: 'x', customer: { phone: '91' } })).rejects.toThrow('razorpay: Authentication failed')
  })
})

describe('MSG91', () => {
  it('sends the code through the OTP template', async () => {
    const calls = fakeFetch({ 'POST https://control.msg91.com/api/v5/flow': () => [200, { type: 'success', message: 'req_1' }] })
    await new Msg91SmsSender({ authKey: 'auth-key-123', templateId: 'tmpl_1' }).sendOtp('919876543210', '482913')
    expect(calls[0]!.headers.authkey).toBe('auth-key-123')
    expect(calls[0]!.body).toEqual({ template_id: 'tmpl_1', short_url: '0', recipients: [{ mobiles: '919876543210', otp: '482913' }] })
  })

  it('throws when MSG91 reports an error', async () => {
    fakeFetch({ 'POST https://control.msg91.com': () => [200, { type: 'error', message: 'Template not approved' }] })
    await expect(new Msg91SmsSender({ authKey: 'auth-key-123', templateId: 't' }).sendOtp('91', '1')).rejects.toThrow('Template not approved')
  })
})

describe('Cashfree DigiLocker KYC', () => {
  const kyc = new CashfreeKycProvider({ clientId: 'cf-id', clientSecret: 'cf-secret-123', env: 'sandbox' })
  const BASE = 'https://sandbox.cashfree.com/verification'

  it('starts a DigiLocker consent for Aadhaar', async () => {
    const calls = fakeFetch({ [`POST ${BASE}/digilocker`]: () => [200, { url: 'https://dl.example/consent', status: 'PENDING' }] })
    const r = await kyc.start({ id: '65f000000000000000000001', phone: '91' }, 'https://bidmart.in/account?kyc=return')
    expect(r).toMatchObject({ status: 'pending', redirectUrl: 'https://dl.example/consent' })
    expect(r.ref).toMatch(/^bm_65f000000000000000000001_/)
    expect(r.ref.length).toBeLessThanOrEqual(50)
    expect(calls[0]!.headers).toMatchObject({ 'x-client-id': 'cf-id', 'x-client-secret': 'cf-secret-123' })
    expect(calls[0]!.body).toMatchObject({ verification_id: r.ref, document_requested: ['AADHAAR'], redirect_url: 'https://bidmart.in/account?kyc=return' })
  })

  it('maps DigiLocker states and keeps only the name and last 4 digits', async () => {
    let state = 'PENDING'
    fakeFetch({
      [`GET ${BASE}/digilocker?`]: () => [200, { status: state }],
      [`GET ${BASE}/digilocker/document/AADHAAR`]: () => [200, { status: 'SUCCESS', name: 'Ravi Kumar', uid: 'xxxxxxxx4821', dob: '1990-01-01' }],
    })
    expect(await kyc.check('v1')).toEqual({ ref: 'v1', status: 'pending' })
    state = 'CONSENT_DENIED'
    expect((await kyc.check('v1')).status).toBe('rejected')
    state = 'EXPIRED'
    expect((await kyc.check('v1')).status).toBe('rejected')
    state = 'AUTHENTICATED'
    expect(await kyc.check('v1')).toEqual({ ref: 'v1', status: 'verified', name: 'Ravi Kumar', docLast4: '4821' })
  })
})

describe('S3 storage', () => {
  it('uploads with immutable caching and builds public URLs it recognises', async () => {
    const send = vi.spyOn(S3Client.prototype, 'send').mockResolvedValue({} as never)
    const s3 = new S3Storage({ bucket: 'bidmart-photos', publicUrl: 'https://img.bidmart.in/', endpoint: 'https://acc.r2.cloudflarestorage.com', accessKeyId: 'a', secretAccessKey: 'b' })
    const { url } = await s3.put('photos/u1/abc.jpg', Buffer.from('x'), 'image/jpeg')
    expect(url).toBe('https://img.bidmart.in/photos/u1/abc.jpg')
    const input = (send.mock.calls[0]![0] as unknown as { input: Record<string, unknown> }).input
    expect(input).toMatchObject({ Bucket: 'bidmart-photos', Key: 'photos/u1/abc.jpg', ContentType: 'image/jpeg', CacheControl: 'public, max-age=31536000, immutable' })
    expect(s3.owns(url, 'photos/u1/')).toBe(true)
    expect(s3.owns(url, 'photos/u2/')).toBe(false)
    expect(s3.owns('https://evil.example/photos/u1/abc.jpg', 'photos/u1/')).toBe(false)
    await expect(s3.put('../x', Buffer.from('x'), 'image/jpeg')).rejects.toThrow('Invalid storage key')
  })
})

describe('environment checks', () => {
  const base = { MONGO_URL: 'mongodb://x', JWT_SECRET: 'a'.repeat(40) }

  it('needs each chosen provider’s keys', () => {
    expect(() => parseEnv({ ...base, PAYMENTS_PROVIDER: 'razorpay' })).toThrow(/RAZORPAY_KEY_ID.*RAZORPAY_KEY_SECRET.*RAZORPAY_WEBHOOK_SECRET/)
    expect(() => parseEnv({ ...base, SMS_PROVIDER: 'msg91' })).toThrow(/MSG91_AUTH_KEY/)
    expect(() => parseEnv({ ...base, SMS_PROVIDER: 'msg91', MSG91_AUTH_KEY: 'key-12345', MSG91_OTP_TEMPLATE_ID: 'tmpl1', DEMO_OTP: '123456' })).toThrow(/DEMO_OTP: only works with SMS_PROVIDER=mock/)
    expect(() => parseEnv({ ...base, KYC_PROVIDER: 'cashfree' })).toThrow(/CASHFREE_CLIENT_ID/)
    expect(() => parseEnv({ ...base, STORAGE_PROVIDER: 's3' })).toThrow(/S3_BUCKET/)
    expect(parseEnv({ ...base, PAYMENTS_PROVIDER: 'razorpay', RAZORPAY_KEY_ID: 'rzp_test_x1', RAZORPAY_KEY_SECRET: 'secret-123', RAZORPAY_WEBHOOK_SECRET: 'secret-456' }).PAYMENTS_PROVIDER).toBe('razorpay')
  })

  it('refuses mock providers and test keys in production unless staging is declared', () => {
    const prod = { ...base, NODE_ENV: 'production' }
    expect(() => parseEnv(prod)).toThrow(/PAYMENTS_PROVIDER: is mock in production/)
    expect(parseEnv({ ...prod, ALLOW_MOCK_PROVIDERS: 'true' }).NODE_ENV).toBe('production')
    const real = {
      ...prod, PAYMENTS_PROVIDER: 'razorpay', RAZORPAY_KEY_SECRET: 'secret-123', RAZORPAY_WEBHOOK_SECRET: 'secret-456',
      SMS_PROVIDER: 'msg91', MSG91_AUTH_KEY: 'key-12345', MSG91_OTP_TEMPLATE_ID: 'tmpl1', KYC_PROVIDER: 'cashfree', CASHFREE_CLIENT_ID: 'cf-1', CASHFREE_CLIENT_SECRET: 'secret-789',
    }
    expect(() => parseEnv({ ...real, RAZORPAY_KEY_ID: 'rzp_test_x1' })).toThrow(/test key in production/)
    expect(parseEnv({ ...real, RAZORPAY_KEY_ID: 'rzp_live_x1' }).PAYMENTS_PROVIDER).toBe('razorpay')
  })
})
