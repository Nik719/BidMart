import { BadgeCheck, ChevronRight, Coins, HandHeart, Landmark, LogOut, MapPin, Package, RefreshCw, ShieldCheck, Store, UserCog, Wallet } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Badge, Button, Card, inputCls, PageTitle, Sheet } from '../components/ui'
import { rupees } from '../lib/format'
import { useStore } from '../store/AppStore'

export default function Account() {
  const { state, me, pointsBalance, walletBalance, addBank, logout, switchUser, resetDemo, setAddress } = useStore()
  const [bankOpen, setBankOpen] = useState(false)
  const [addrOpen, setAddrOpen] = useState(false)
  const [addr, setAddr] = useState(me.address ?? '')

  const links = [
    { to: '/orders', icon: Package, label: 'Orders', sub: 'Track pickup, quality check and delivery' },
    { to: '/selling', icon: Store, label: 'My listings', sub: 'Edit, boost and see offers' },
    { to: '/wallet', icon: Wallet, label: 'Wallet', sub: `${rupees(walletBalance())} · refunds only` },
    { to: '/points', icon: Coins, label: 'Points', sub: `${pointsBalance()} points` },
    { to: '/donate', icon: HandHeart, label: 'Donations', sub: 'Give to verified NGOs, earn 100 points' },
    { to: '/policies', icon: ShieldCheck, label: 'Delivery, returns & cancellations', sub: 'How the 3-day guarantee works' },
  ]
  if (me.isAdmin) links.unshift({ to: '/ops', icon: UserCog, label: 'Ops console', sub: 'Review listings and run orders' })

  return (
    <div className="mx-auto max-w-2xl">
      <PageTitle title="Account" />
      <Card className="mb-4 flex items-center gap-3">
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-100 text-lg font-bold text-brand-700">{me.name[0]}</span>
        <div className="flex-1">
          <p className="font-semibold">{me.name}</p>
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
        <button onClick={() => setAddrOpen(true)} className="rounded-2xl border border-stone-200 bg-white p-3 text-left">
          <MapPin className="mb-1 h-5 w-5 text-brand-700" />
          <p className="text-sm font-semibold">Delivery address</p>
          <p className="line-clamp-1 text-xs text-stone-500">{me.address ?? 'Add address'}</p>
        </button>
        <button onClick={() => setBankOpen(true)} className="rounded-2xl border border-stone-200 bg-white p-3 text-left">
          <Landmark className="mb-1 h-5 w-5 text-brand-700" />
          <p className="text-sm font-semibold">Payout account</p>
          <p className="text-xs text-stone-500">{me.bankAdded ? 'Bank account added' : 'Needed at your first sale'}</p>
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

      <Card className="mb-4 border-dashed bg-stone-50">
        <p className="mb-1 font-semibold">Demo controls</p>
        <p className="mb-3 text-xs text-stone-500">Switch roles to try every side of the marketplace. Data is stored only in this browser.</p>
        <div className="flex flex-wrap gap-2">
          {state.users.map((u) => (
            <Button key={u.id} size="sm" variant={u.id === me.id ? 'primary' : 'secondary'} onClick={() => switchUser(u.id)}>
              {u.isAdmin ? 'Ops team' : u.id === 'u_me' ? 'Demo buyer' : `Seller ${u.name}`}
            </Button>
          ))}
        </div>
        <Button size="sm" variant="ghost" className="mt-3" onClick={resetDemo}>
          <RefreshCw className="h-4 w-4" /> Reset demo data
        </Button>
      </Card>

      <Button variant="danger" className="w-full" onClick={logout}>
        <LogOut className="h-4 w-4" /> Log out
      </Button>

      <Sheet open={bankOpen} onClose={() => setBankOpen(false)} title="Payout account">
        {me.bankAdded ? (
          <p className="text-sm">Your bank account is added. Sale money is paid out here after the buyer’s 3-day guarantee ends.</p>
        ) : (
          <>
            <p className="mb-3 text-sm text-stone-600">We pay you through our payment partner. Your details go straight to them; BidMart never stores your full account number.</p>
            <div className="space-y-2">
              <input className={inputCls} placeholder="Account holder name" aria-label="Account holder name" />
              <input className={inputCls} placeholder="UPI ID or IFSC + account (demo — don’t enter real details)" aria-label="UPI or bank" />
            </div>
            <Button
              className="mt-4 w-full"
              onClick={() => {
                addBank()
                setBankOpen(false)
              }}
            >
              Save (demo)
            </Button>
          </>
        )}
      </Sheet>
      <Sheet open={addrOpen} onClose={() => setAddrOpen(false)} title="Delivery address">
        <textarea className={inputCls} rows={3} value={addr} onChange={(e) => setAddr(e.target.value)} aria-label="Address" />
        <Button
          className="mt-4 w-full"
          disabled={addr.trim().length < 10}
          onClick={() => {
            setAddress(addr.trim())
            setAddrOpen(false)
          }}
        >
          Save address
        </Button>
      </Sheet>
    </div>
  )
}
