import { ClipboardCheck, PackageCheck, RotateCcw, ShieldCheck, Truck } from 'lucide-react'
import { RULES } from '../lib/rules'

export const PROMISES = [
  { icon: ClipboardCheck, title: 'Quality checked', text: 'Every item is checked against the listing at pickup.' },
  { icon: Truck, title: 'Doorstep delivery', text: `Flat ₹${RULES.deliveryFee} within the city.` },
  { icon: RotateCcw, title: `${RULES.guaranteeDays}-day guarantee`, text: 'Return it if it’s significantly different from the listing.' },
  { icon: ShieldCheck, title: 'Payment held safely', text: 'The seller is paid only after the guarantee ends.' },
]

export function TrustStrip({ compact }: { compact?: boolean }) {
  return (
    <div className={compact ? 'grid grid-cols-2 gap-2' : 'grid grid-cols-2 gap-3 md:grid-cols-4'}>
      {PROMISES.map((p) => (
        <div key={p.title} className="flex gap-2.5 rounded-2xl bg-brand-50 p-3">
          <p.icon className="mt-0.5 h-5 w-5 shrink-0 text-brand-700" />
          <div>
            <p className="text-sm font-semibold text-brand-900">{p.title}</p>
            {!compact && <p className="text-xs text-brand-900/70">{p.text}</p>}
          </div>
        </div>
      ))}
    </div>
  )
}

export function PaymentLogos() {
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold text-stone-600">
      {['UPI', 'RuPay', 'Visa', 'Mastercard', 'Net banking'].map((m) => (
        <span key={m} className="rounded border border-stone-200 bg-white px-1.5 py-0.5">
          {m}
        </span>
      ))}
      <span className="flex items-center gap-1 text-stone-500">
        <PackageCheck className="h-3.5 w-3.5" /> Secured by the payment gateway
      </span>
    </div>
  )
}
