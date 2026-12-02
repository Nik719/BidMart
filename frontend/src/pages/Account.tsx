import clsx from 'clsx'
import { BadgeCheck, ChevronRight, Coins, HandHeart, Landmark, LogOut, MapPin, Package, ShieldCheck, Store, UserCog, Wallet } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Badge, Button, Card, FormError, inputCls, PageTitle, Sheet } from '../components/ui'
import { api } from '../lib/api'
import { rupees } from '../lib/format'
import { useStore } from '../store/AppStore'

export default function Account() {
  const nav = useNavigate()
  const { me: maybeMe, refreshMe, updateMe, logout, city, setCityPickerOpen } = useStore()
  const [bankOpen, setBankOpen] = useState(false)
  const [addrOpen, setAddrOpen] = useState(false)
  const [addr, setAddr] = useState(maybeMe?.address ?? '')
  const [payMethod, setPayMethod] = useState<'upi' | 'bank'>('upi')
  const [upiId, setUpiId] = useState('')
  const [account, setAccount] = useState('')
  const [ifsc, setIfsc] = useState('')
  const [holder, setHolder] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  // Balances change on other pages and by background jobs (payouts), so refresh on every visit.
  useEffect(() => {
    void refreshMe().catch(() => undefined)
  }, [refreshMe])

  if (!maybeMe) return null
  const me = maybeMe
  const run = async (fn: () => Promise<unknown>, close: () => void) => {
    setBusy(true)
    setError('')
    try {
      await fn()
      await refreshMe()
      close()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const links = [
    { to: '/orders', icon: Package, label: 'Orders', sub: 'Track pickup, quality check and delivery' },
    { to: '/selling', icon: Store, label: 'My listings', sub: 'Edit, boost and see offers' },
    { to: '/wallet', icon: Wallet, label: 'Wallet', sub: `${rupees(me.walletBalance ?? 0)} · refunds only` },
    { to: '/points', icon: Coins, label: 'Points', sub: `${me.pointsBalance ?? 0} points` },
    { to: '/donate', icon: HandHeart, label: 'Donations', sub: 'Give to verified NGOs, earn 100 points' },
    { to: '/policies', icon: ShieldCheck, label: 'Delivery, returns & cancellations', sub: 'How the 3-day guarantee works' },
  ]
  if (me.isAdmin) links.unshift({ to: '/ops', icon: UserCog, label: 'Ops console', sub: 'Review listings and run orders' })

  return (
    <div className="mx-auto max-w-2xl">
      <PageTitle title="Account" />
      <Card className="mb-4 flex items-center gap-3">
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-100 text-lg font-bold text-brand-700">{(me.name || '?')[0]}</span>
        <div className="flex-1">
          <p className="font-semibold">{me.name || 'Add your name'}</p>
          <p className="text-xs text-stone-500">
            +91 {me.phone.slice(-10)} ·{' '}
            <button className="font-semibold text-brand-700" onClick={() => setCityPickerOpen(true)}>
              {city?.name ?? 'Choose city'}
            </button>
          </p>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {me.phoneVerified && <Badge tone="brand">Phone verified</Badge>}
            {me.kycVerified ? (
              <Badge tone="brand">
                <BadgeCheck className="h-3 w-3" /> Verified seller
              </Badge>
            ) : (
              <Link to="/sell">
                <Badge tone="accent">Verify to sell</Badge>
              </Link>
            )}
          </div>
        </div>
      </Card>

      <div className="mb-4 grid grid-cols-2 gap-3">
        <button onClick={() => { setError(''); setAddrOpen(true) }} className="rounded-2xl border border-stone-200 bg-white p-3 text-left">
          <MapPin className="mb-1 h-5 w-5 text-brand-700" />
          <p className="text-sm font-semibold">Delivery address</p>
          <p className="line-clamp-1 text-xs text-stone-500">{me.address ?? 'Add address'}</p>
        </button>
        <button onClick={() => { setError(''); setBankOpen(true) }} className="rounded-2xl border border-stone-200 bg-white p-3 text-left">
          <Landmark className="mb-1 h-5 w-5 text-brand-700" />
          <p className="text-sm font-semibold">Payout account</p>
          <p className="text-xs text-stone-500">{me.payout ? `${me.payout.method === 'upi' ? 'UPI' : 'Bank'} ${me.payout.masked}` : 'Needed at your first sale'}</p>
        </button>
      </div>

      <ul className="mb-6 divide-y divide-stone-200 overflow-hidden rounded-2xl border border-stone-200 bg-white">
        {links.map((l) => (
          <li key={l.to}>
            <Link to={l.to} className="flex items-center gap-3 p-3.5 hover:bg-stone-50">
              <l.icon className="h-5 w-5 text-stone-600" />
              <span className="flex-1">
                <span className="block text-sm font-medium">{l.label}</span>
                <span className="block text-xs text-stone-500">{l.sub}</span>
              </span>
              <ChevronRight className="h-4 w-4 text-stone-400" />
            </Link>
          </li>
        ))}
      </ul>

      <Button
        variant="danger"
        className="w-full"
        onClick={() => {
          logout()
          nav('/', { replace: true })
        }}
      >
        <LogOut className="h-4 w-4" /> Log out
      </Button>

      <Sheet open={bankOpen} onClose={() => setBankOpen(false)} title="Payout account">
        {me.payout && <p className="mb-3 rounded-xl bg-brand-50 p-3 text-sm text-brand-900">Payouts go to {me.payout.method === 'upi' ? 'UPI' : 'bank account'} {me.payout.masked}. You can change it below.</p>}
        <p className="mb-3 text-sm text-stone-600">We pay you through our payment partner after the buyer’s 3-day guarantee ends. BidMart keeps only a masked copy of your details.</p>
        <div className="mb-3 inline-flex rounded-xl bg-stone-100 p-1">
          {(['upi', 'bank'] as const).map((m) => (
            <button key={m} onClick={() => setPayMethod(m)} className={clsx('rounded-lg px-4 py-1.5 text-sm font-medium', payMethod === m ? 'bg-white shadow-sm' : 'text-stone-600')}>
              {m === 'upi' ? 'UPI ID' : 'Bank account'}
            </button>
          ))}
        </div>
        {payMethod === 'upi' ? (
          <input className={inputCls} placeholder="yourname@okbank" value={upiId} onChange={(e) => setUpiId(e.target.value.trim())} aria-label="UPI ID" autoCapitalize="none" />
        ) : (
          <div className="space-y-2">
            <input className={inputCls} inputMode="numeric" placeholder="Account number" value={account} onChange={(e) => setAccount(e.target.value.replace(/\D/g, ''))} aria-label="Account number" maxLength={18} />
            <input className={inputCls} placeholder="IFSC, e.g. SBIN0001234" value={ifsc} onChange={(e) => setIfsc(e.target.value.toUpperCase().trim())} aria-label="IFSC" maxLength={11} />
            <input className={inputCls} placeholder={`Account holder name${me.name ? ` (default: ${me.name})` : ''}`} value={holder} onChange={(e) => setHolder(e.target.value)} aria-label="Account holder name" maxLength={100} />
          </div>
        )}
        <div className="mt-2">
          <FormError error={error} />
        </div>
        <Button
          className="mt-4 w-full"
          disabled={busy || (payMethod === 'upi' ? !upiId.includes('@') : account.length < 9 || ifsc.length !== 11)}
          onClick={() =>
            void run(() => api.setPayout(payMethod === 'upi' ? { method: 'upi', upiId } : { method: 'bank', accountNumber: account, ifsc, holderName: holder.trim() || undefined }), () => {
              setBankOpen(false)
              setUpiId('')
              setAccount('')
              setIfsc('')
              setHolder('')
            })
          }
        >
          Save payout account
        </Button>
      </Sheet>
      <Sheet open={addrOpen} onClose={() => setAddrOpen(false)} title="Delivery address">
        <textarea className={inputCls} rows={3} value={addr} onChange={(e) => setAddr(e.target.value)} aria-label="Address" />
        <div className="mt-2">
          <FormError error={error} />
        </div>
        <Button className="mt-4 w-full" disabled={addr.trim().length < 10 || busy} onClick={() => void run(() => updateMe({ address: addr.trim() }), () => setAddrOpen(false))}>
          Save address
        </Button>
      </Sheet>
    </div>
  )
}
