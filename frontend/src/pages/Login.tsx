import { ShieldCheck } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Logo } from '../components/Layout'
import { Button, Card, Field, FormError, inputCls } from '../components/ui'
import { useStore } from '../store/AppStore'

// Seeded demo accounts (npm run seed -- --demo). Shown only in development builds.
const DEMO_LOGINS = [
  ['9000000001', 'Buyer'],
  ['9000000002', 'Seller, Bengaluru'],
  ['9000000003', 'Seller, Mumbai'],
  ['9000000004', 'Seller, Patna'],
  ['9000000005', 'Ops, Bengaluru'],
  ['9000000006', 'Admin'],
] as const

/** Only same-site paths, so a crafted ?next= can't send people to another website. */
const safeNext = (next: string | null) => (next && next.startsWith('/') && !next.startsWith('//') ? next : '/')

export default function Login() {
  const { t } = useTranslation()
  const nav = useNavigate()
  const [params] = useSearchParams()
  const { requestOtp, verifyOtp, updateMe, cities, cityId, setCity } = useStore()
  const [step, setStep] = useState<'phone' | 'code' | 'profile'>('phone')
  const [phone, setPhone] = useState('')
  const [otp, setOtp] = useState('')
  const [name, setName] = useState('')
  const [city, setCityField] = useState(cityId ?? '')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [resendIn, setResendIn] = useState(0)
  const next = safeNext(params.get('next'))

  useEffect(() => {
    if (resendIn <= 0) return
    const id = setTimeout(() => setResendIn((n) => n - 1), 1000)
    return () => clearTimeout(id)
  }, [resendIn])

  const run = async (fn: () => Promise<void>) => {
    setBusy(true)
    setErr('')
    try {
      await fn()
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const send = (e?: FormEvent) => {
    e?.preventDefault()
    if (!/^[6-9]\d{9}$/.test(phone)) return setErr('Enter a 10-digit Indian mobile number.')
    void run(async () => {
      await requestOtp(phone)
      setStep('code')
      setOtp('')
      setResendIn(30)
    })
  }
  const verify = (e: FormEvent) => {
    e.preventDefault()
    if (!/^\d{6}$/.test(otp)) return setErr('The code has 6 digits.')
    void run(async () => {
      const r = await verifyOtp(phone, otp)
      if (r.isNew || !r.me.city) {
        setName(r.me.name ?? '')
        setCityField(r.me.city ?? cityId ?? '')
        setStep('profile')
      } else nav(next, { replace: true })
    })
  }
  const saveProfile = (e: FormEvent) => {
    e.preventDefault()
    if (name.trim().length < 2) return setErr('Enter your name.')
    if (!city) return setErr(t('city.pick'))
    void run(async () => {
      await updateMe({ name: name.trim(), city })
      setCity(city)
      nav(next, { replace: true })
    })
  }

  return (
    <div className="mx-auto mt-6 max-w-sm">
      <div className="mb-6 flex justify-center">
        <Logo />
      </div>
      <Card className="p-6">
        <h1 className="text-xl font-bold">{step === 'phone' ? 'Log in or sign up' : step === 'code' ? 'Enter the code' : 'Welcome to BidMart'}</h1>
        <p className="mt-1 mb-5 text-sm text-stone-600">
          {step === 'phone' ? 'Use your mobile number. No password needed.' : step === 'code' ? `We sent a 6-digit code to +91 ${phone}.` : 'Tell us your name and city to finish.'}
        </p>
        {step === 'phone' && (
          <form onSubmit={send} className="space-y-3">
            <div className="flex">
              <span className="flex items-center rounded-l-xl border border-r-0 border-stone-300 bg-stone-50 px-3 text-sm">+91</span>
              <input className={`${inputCls} rounded-l-none`} inputMode="numeric" autoComplete="tel-national" maxLength={10} value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))} placeholder="Mobile number" aria-label="Mobile number" autoFocus />
            </div>
            <FormError error={err} />
            <Button type="submit" className="w-full" size="lg" disabled={busy}>
              {busy ? 'Sending…' : 'Get code'}
            </Button>
          </form>
        )}
        {step === 'code' && (
          <form onSubmit={verify} className="space-y-3">
            <input className={`${inputCls} text-center text-lg tracking-[0.5em]`} inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))} aria-label="One-time code" autoFocus />
            {import.meta.env.DEV && <p className="text-xs text-stone-500">Test mode: the code is 123456 (DEMO_OTP). No SMS is sent.</p>}
            <FormError error={err} />
            <Button type="submit" className="w-full" size="lg" disabled={busy}>
              {busy ? 'Checking…' : 'Verify and continue'}
            </Button>
            <div className="flex justify-between text-sm">
              <button type="button" onClick={() => setStep('phone')} className="text-brand-700">
                Change number
              </button>
              <button type="button" onClick={() => send()} disabled={resendIn > 0 || busy} className="text-brand-700 disabled:text-stone-400">
                {resendIn > 0 ? `Resend in ${resendIn}s` : 'Resend code'}
              </button>
            </div>
          </form>
        )}
        {step === 'profile' && (
          <form onSubmit={saveProfile} className="space-y-3">
            <Field label="Your name" hint="Shown to buyers and sellers. Your number never is.">
              <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoComplete="name" autoFocus />
            </Field>
            <Field label={t('city.pick')}>
              <select className={inputCls} value={city} onChange={(e) => setCityField(e.target.value)}>
                <option value="">Select</option>
                {cities.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}, {c.state}
                  </option>
                ))}
              </select>
            </Field>
            <FormError error={err} />
            <Button type="submit" className="w-full" size="lg" disabled={busy}>
              Continue
            </Button>
          </form>
        )}
      </Card>
      <p className="mt-4 flex items-center justify-center gap-1.5 text-xs text-stone-500">
        <ShieldCheck className="h-4 w-4" /> Your number is never shown to other users.
      </p>
      {import.meta.env.DEV && step === 'phone' && (
        <Card className="mt-4 border-dashed bg-stone-50">
          <p className="mb-2 text-xs font-semibold text-stone-600">Demo accounts (after npm run seed -- --demo)</p>
          <div className="flex flex-wrap gap-1.5">
            {DEMO_LOGINS.map(([p, label]) => (
              <button key={p} type="button" onClick={() => setPhone(p)} className="rounded-full border border-stone-300 bg-white px-2.5 py-1 text-xs">
                {label}
              </button>
            ))}
          </div>
        </Card>
      )}
    </div>
  )
}
