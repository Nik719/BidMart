import { afterEach, describe, expect, it } from 'vitest'
import { User } from '../src/models'
import { setProviders } from '../src/providers'
import { MockKycProvider } from '../src/providers/mock'
import type { KycProvider, KycResult } from '../src/providers/types'
import { api, login, useDb } from './helpers'

useDb()
afterEach(() => setProviders({ kyc: new MockKycProvider() }))

/** Behaves like DigiLocker: start returns a consent link; check reports whatever the test sets. */
class RedirectKyc implements KycProvider {
  readonly name = 'fake'
  next: KycResult['status'] = 'pending'
  returnUrl = ''
  async start(_u: { id: string }, returnUrl: string): Promise<KycResult> {
    this.returnUrl = returnUrl
    return { ref: 'v1', status: 'pending', redirectUrl: 'https://digilocker.example/consent' }
  }
  async check(ref: string): Promise<KycResult> {
    return this.next === 'verified' ? { ref, status: 'verified', name: 'Ravi Kumar', docLast4: '4821' } : { ref, status: this.next, reason: this.next === 'rejected' ? 'Consent was not given in DigiLocker.' : undefined }
  }
}

describe('ID verification through a redirect provider', () => {
  it('sends the seller to DigiLocker and verifies on return', async () => {
    const kyc = new RedirectKyc()
    setProviders({ kyc })
    const u = await login()
    const start = await api().post('/me/kyc').set(u.auth).expect(200)
    expect(start.body).toMatchObject({ kycVerified: false, kyc: { status: 'pending' }, kycRedirectUrl: 'https://digilocker.example/consent' })
    expect(kyc.returnUrl).toBe('http://localhost:5173/sell?kyc=return')

    expect((await api().post('/me/kyc/refresh').set(u.auth).expect(200)).body.kyc.status).toBe('pending')
    kyc.next = 'verified'
    const done = await api().post('/me/kyc/refresh').set(u.auth).expect(200)
    expect(done.body).toMatchObject({ kycVerified: true, kyc: { status: 'verified' } })
    expect((await User.findById(u.id).lean())!.kyc).toMatchObject({ provider: 'fake', name: 'Ravi Kumar', docLast4: '4821' })
  })

  it('shows why a check failed and lets the seller start again', async () => {
    const kyc = new RedirectKyc()
    setProviders({ kyc })
    const u = await login()
    await api().post('/me/kyc').set(u.auth).expect(200)
    kyc.next = 'rejected'
    const r = await api().post('/me/kyc/refresh').set(u.auth).expect(200)
    expect(r.body.kyc).toEqual({ status: 'rejected', reason: 'Consent was not given in DigiLocker.' })
    expect((await api().post('/me/kyc').set(u.auth).expect(200)).body.kycRedirectUrl).toBeTruthy()
  })
})
