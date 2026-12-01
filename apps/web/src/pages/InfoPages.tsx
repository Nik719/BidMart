import { AlertTriangle, ClipboardCheck, RotateCcw, ShieldCheck, Truck, XCircle } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { TrustStrip } from '../components/Trust'
import { Button, Card, PageTitle } from '../components/ui'
import { rupees } from '../lib/format'
import { RULES } from '../lib/rules'

function Section({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <Card>
      <h2 className="mb-2 flex items-center gap-2 font-bold">
        {icon} {title}
      </h2>
      <div className="space-y-2 text-sm text-stone-700">{children}</div>
    </Card>
  )
}

export function Policies() {
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <PageTitle title="Delivery, returns and cancellations" subtitle="Plain-language summary. The full terms apply at checkout." />
      <TrustStrip />
      <Section icon={<Truck className="h-5 w-5 text-brand-700" />} title="Pickup and delivery">
        <p>After you pay, the seller picks a pickup slot. Our partner collects the item, it’s checked, and then delivered to your address, usually within 2–3 days in Bengaluru.</p>
        <p>Delivery costs a flat {rupees(RULES.deliveryFee)} per order. Sellers pay nothing for pickup.</p>
      </Section>
      <Section icon={<ClipboardCheck className="h-5 w-5 text-brand-700" />} title="Quality check">
        <p>Every item is checked against its listing using a category checklist (for phones: screen, battery health, cameras, IMEI and more). You can see the report in your order.</p>
        <p>If any check fails, the order is cancelled and you get a full refund. The item goes back to the seller.</p>
      </Section>
      <Section icon={<RotateCcw className="h-5 w-5 text-brand-700" />} title={`${RULES.guaranteeDays}-day guarantee and returns`}>
        <p>You have {RULES.guaranteeDays} days after delivery to check the item. If it is significantly different from the listing (damaged, not working, different model or specs, missing parts, or condition much worse than shown), request a return in your order.</p>
        <p>We collect it for free, check it, and refund you in full. Change-of-mind returns aren’t covered.</p>
        <p>If you don’t raise a return within {RULES.guaranteeDays} days, or you tap “All good”, the seller is paid.</p>
      </Section>
      <Section icon={<XCircle className="h-5 w-5 text-brand-700" />} title="Cancellations">
        <p>Cancel for free any time before pickup.</p>
        <p>
          After the item has been picked up, a cancellation fee of {RULES.cancelFeeRate * 100}% of the item price applies (minimum {rupees(RULES.cancelFeeMin)}, maximum {rupees(RULES.cancelFeeMax)}), because the pickup and check have already happened.
        </p>
      </Section>
      <Section icon={<ShieldCheck className="h-5 w-5 text-brand-700" />} title="Fees">
        <p>Sellers: 0% commission. Optionally, a seller can cover the buyer’s protection fee to get a “Free protection” tag.</p>
        <p>
          Buyers: {RULES.protectionRate * 100}% buyer protection fee (minimum {rupees(RULES.protectionMin)}, maximum {rupees(RULES.protectionMax)}, GST included) plus {rupees(RULES.deliveryFee)} delivery.
        </p>
        <p>Refunds go to your BidMart wallet instantly, or to your original payment method in 5–7 working days.</p>
      </Section>
    </div>
  )
}

export function Safety() {
  const tips = [
    'Keep all chat and payment inside BidMart. Deals outside the app aren’t covered by the guarantee.',
    'Never share OTPs, UPI PINs or card details in chat. BidMart staff will never ask for them.',
    'Phone numbers, emails and links are hidden in chat and listings automatically.',
    'Report a listing or user if something feels wrong; our team reviews every report.',
    'Sellers: hand the item over only at your scheduled pickup slot, after the partner finishes the quality check.',
  ]
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <PageTitle title="Staying safe" />
      <Card>
        <ul className="space-y-3 text-sm">
          {tips.map((t) => (
            <li key={t} className="flex gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-accent-700" /> {t}
            </li>
          ))}
        </ul>
      </Card>
      <Link to="/policies">
        <Button variant="secondary">Read delivery and return policies</Button>
      </Link>
    </div>
  )
}

export function NotFound() {
  return (
    <div className="py-16 text-center">
      <p className="text-5xl font-extrabold text-brand-700">404</p>
      <p className="mt-2 text-stone-600">This page doesn’t exist.</p>
      <Link to="/" className="mt-6 inline-block">
        <Button>Go home</Button>
      </Link>
    </div>
  )
}
