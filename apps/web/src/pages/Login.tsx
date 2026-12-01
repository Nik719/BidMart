import { ShieldCheck } from 'lucide-react'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Logo } from '../components/Layout'
import { Button, Card, inputCls } from '../components/ui'
import { useStore } from '../store/AppStore'

const DEMO_OTP = '123456'

export default function Login() {
  const nav = useNavigate()
  const [params] = useSearchParams()
  const { login } = useStore()
  const [phone, setPhone] = useState('')
  const [sent, setSent] = useState(false)
  const [otp, setOtp] = useState('')
  const [err, setErr] = useState('')

  const send = (e: FormEvent) => {
    e.preventDefault()
    if (!/^[6-9]\d{9}$/.test(phone)) return setErr('Enter a 10-digit Indian mobile number.')
    setErr('')
    setSent(true)
  }
  const verify = (e: FormEvent) => {
    e.preventDefault()
    if (otp !== DEMO_OTP) return setErr('That code didn’t match. In this demo the code is 123456.')
    login()
    nav(params.get('next') ?? '/', { replace: true })
  }

  return (
    <div className="mx-auto mt-6 max-w-sm">
      <div className="mb-6 flex justify-center">
        <Logo />
      </div>
      <Card className="p-6">
        <h1 className="text-xl font-bold">{sent ? 'Enter the code' : 'Log in or sign up'}</h1>
        <p className="mt-1 mb-5 text-sm text-stone-600">{sent ? `We sent a 6-digit code to +91 ${phone}.` : 'Use your mobile number. No password needed.'}</p>
        {!sent ? (
          <form onSubmit={send} className="space-y-3">
            <div className="flex">
              <span className="flex items-center rounded-l-xl border border-r-0 border-stone-300 bg-stone-50 px-3 text-sm">+91</span>
              <input className={`${inputCls} rounded-l-none`} inputMode="numeric" maxLength={10} value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))} placeholder="Mobile number" aria-label="Mobile number" autoFocus />
            </div>
            {err && <p className="text-sm text-red-600">{err}</p>}
            <Button type="submit" className="w-full" size="lg">
              Get code
            </Button>
          </form>
        ) : (
          <form onSubmit={verify} className="space-y-3">
            <input className={`${inputCls} text-center text-lg tracking-[0.5em]`} inputMode="numeric" maxLength={6} value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))} aria-label="One-time code" autoFocus />
            <p className="text-xs text-stone-500">Demo: use {DEMO_OTP}. No SMS is sent.</p>
            {err && <p className="text-sm text-red-600">{err}</p>}
            <Button type="submit" className="w-full" size="lg">
              Verify and continue
            </Button>
            <button type="button" onClick={() => setSent(false)} className="w-full text-sm text-brand-700">
              Change number
            </button>
          </form>
        )}
      </Card>
      <p className="mt-4 flex items-center justify-center gap-1.5 text-xs text-stone-500">
        <ShieldCheck className="h-4 w-4" /> Your number is never shown to other users.
      </p>
    </div>
  )
}
