import clsx from 'clsx'
import { CreditCard, Landmark, Loader2, Lock, MapPin, Smartphone, Wallet } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ItemImage } from '../components/ItemImage'
import { Button, Card, EmptyState, inputCls, PageTitle, Row, Sheet } from '../components/ui'
import { rupees } from '../lib/format'
import { RULES, cancellationFee, maxPointsForFee, pointsToRupees, protectionFee } from '../lib/rules'
import { useStore } from '../store/AppStore'

const METHODS = [
  { id: 'upi', label: 'UPI', sub: 'Any UPI app', icon: Smartphone },
  { id: 'rupay_cc', label: 'RuPay credit card on UPI', sub: 'Pay with your credit card through UPI', icon: CreditCard },
  { id: 'card', label: 'Debit / credit card', sub: 'Visa, Mastercard, RuPay', icon: CreditCard },
  { id: 'netbanking', label: 'Net banking', sub: 'All major banks', icon: Landmark },
]

export default function Checkout() {
  const { id = '' } = useParams()
  const nav = useNavigate()
  const { listing, me, pointsBalance, walletBalance, agreedPrice, placeOrder, setAddress } = useStore()
  const l = listing(id)
  const [method, setMethod] = useState('upi')
  const [usePts, setUsePts] = useState(false)
  const [useWal, setUseWal] = useState(false)
  const [address, setAddr] = useState(me.address ?? '')
  const [editAddr, setEditAddr] = useState(!me.address)
  const [paying, setPaying] = useState(false)
  const [agree, setAgree] = useState(false)

  if (!l || l.status !== 'live')
    return <EmptyState icon={<Lock className="h-10 w-10" />} title="This item can’t be bought right now" action={<Link to="/browse"><Button>Browse items</Button></Link>} />

  const price = agreedPrice(l.id) ?? l.price
  const fee = l.sellerCoversFee ? 0 : protectionFee(price)
  const points = usePts ? maxPointsForFee(fee, pointsBalance()) : 0
  const pointsOff = pointsToRupees(points)
  const beforeWallet = price + fee + RULES.deliveryFee - pointsOff
  const wallet = useWal ? Math.min(walletBalance(), beforeWallet) : 0
  const total = beforeWallet - wallet

  const pay = () => {
    setPaying(true)
    setTimeout(() => {
      if (address !== me.address) setAddress(address)
      const orderId = placeOrder(l.id, { price, usePoints: points, useWallet: wallet, payMethod: METHODS.find((m) => m.id === method)!.label, address })
      nav(`/orders/${orderId}?new=1`, { replace: true })
    }, 1200)
  }

  return (
    <div className="mx-auto max-w-2xl">
      <PageTitle title="Checkout" subtitle="Your money is held safely until the 3-day guarantee ends." />
      <div className="space-y-4">
        <Card className="flex gap-3">
          <ItemImage listing={l} className="h-20 w-20 shrink-0 rounded-xl" />
          <div>
            <p className="font-semibold">{l.title}</p>
            <p className="text-sm text-stone-600">Sold by {l.area} seller · picked up and checked by BidMart</p>
            <p className="mt-1 font-bold">{rupees(price)}</p>
          </div>
        </Card>

        <Card>
          <div className="mb-2 flex items-center justify-between">
            <p className="flex items-center gap-2 font-semibold">
              <MapPin className="h-4 w-4 text-brand-700" /> Delivery address
            </p>
            {!editAddr && (
              <button className="text-sm font-semibold text-brand-700" onClick={() => setEditAddr(true)}>
                Change
              </button>
            )}
          </div>
          {editAddr ? (
            <textarea className={inputCls} rows={3} value={address} onChange={(e) => setAddr(e.target.value)} placeholder="Flat, street, area, pincode" aria-label="Delivery address" />
          ) : (
            <p className="text-sm text-stone-700">{address}</p>
          )}
          <p className="mt-2 text-xs text-stone-500">Delivery in 2–3 days within Bengaluru.</p>
        </Card>

        <Card className="space-y-2">
          <p className="font-semibold">Save with points and wallet</p>
          <label className={clsx('flex items-center justify-between gap-3 text-sm', (fee === 0 || pointsBalance() < 10) && 'opacity-50')}>
            <span>
              Use points on the protection fee <span className="text-stone-500">({pointsBalance()} available, up to 50% of the fee)</span>
            </span>
            <input type="checkbox" disabled={fee === 0 || pointsBalance() < 10} checked={usePts} onChange={(e) => setUsePts(e.target.checked)} className="h-5 w-5 accent-brand-700" />
          </label>
          <label className={clsx('flex items-center justify-between gap-3 text-sm', walletBalance() <= 0 && 'opacity-50')}>
            <span className="flex items-center gap-1.5">
              <Wallet className="h-4 w-4" /> Use wallet balance <span className="text-stone-500">({rupees(walletBalance())})</span>
            </span>
            <input type="checkbox" disabled={walletBalance() <= 0} checked={useWal} onChange={(e) => setUseWal(e.target.checked)} className="h-5 w-5 accent-brand-700" />
          </label>
        </Card>

        <Card>
          <p className="mb-2 font-semibold">Payment method</p>
          <div className="space-y-2">
            {METHODS.map((m) => (
              <label key={m.id} className={clsx('flex cursor-pointer items-center gap-3 rounded-xl border p-3', method === m.id ? 'border-brand-600 bg-brand-50' : 'border-stone-200')}>
                <input type="radio" name="method" checked={method === m.id} onChange={() => setMethod(m.id)} className="accent-brand-700" />
                <m.icon className="h-5 w-5 text-stone-600" />
                <span>
                  <span className="block text-sm font-medium">{m.label}</span>
                  <span className="block text-xs text-stone-500">{m.sub}</span>
                </span>
              </label>
            ))}
          </div>
        </Card>

        <Card>
          <Row label="Item price" value={rupees(price)} />
          <Row label={l.sellerCoversFee ? 'Buyer protection (paid by seller)' : 'Buyer protection (5%, GST incl.)'} value={l.sellerCoversFee ? 'Free' : rupees(fee)} />
          <Row label="Pickup, quality check & delivery" value={rupees(RULES.deliveryFee)} />
          {pointsOff > 0 && <Row label={`Points (${points})`} value={`−${rupees(pointsOff)}`} />}
          {wallet > 0 && <Row label="Wallet" value={`−${rupees(wallet)}`} />}
          <Row strong label="Total" value={rupees(total)} />
        </Card>

        <label className="flex items-start gap-2 text-sm text-stone-700">
          <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-0.5 h-4 w-4 accent-brand-700" />
          <span>
            I agree to the <Link to="/policies" className="font-semibold text-brand-700">delivery, return and cancellation policies</Link>: free cancellation before pickup; after pickup a cancellation fee of {rupees(cancellationFee(price))} applies.
          </span>
        </label>

        <Button size="lg" className="w-full" disabled={!agree || address.trim().length < 10} onClick={pay}>
          <Lock className="h-4 w-4" /> Pay {rupees(total)}
        </Button>
        <p className="text-center text-xs text-stone-500">Prototype: no real payment is made.</p>
      </div>

      <Sheet open={paying} onClose={() => undefined} title="Processing payment">
        <div className="flex flex-col items-center py-6 text-center">
          <Loader2 className="mb-3 h-10 w-10 animate-spin text-brand-700" />
          <p className="font-semibold">Confirming {rupees(total)} via {METHODS.find((m) => m.id === method)?.label}</p>
          <p className="mt-1 text-sm text-stone-500">Test mode: simulating the payment gateway.</p>
        </div>
      </Sheet>
    </div>
  )
}
