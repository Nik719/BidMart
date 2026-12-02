import clsx from 'clsx'
import { CheckCircle2, ClipboardCheck, PartyPopper, RotateCcw, Star, Wrench, XCircle } from 'lucide-react'
import { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { ItemImage } from '../components/ItemImage'
import { OrderTimeline, STATUS_LABEL } from '../components/OrderTimeline'
import { Badge, Button, Card, EmptyState, ErrorState, FormError, inputCls, Loading, PageTitle, Row, Sheet } from '../components/ui'
import { api } from '../lib/api'
import type { ApiOrder } from '../lib/api'
import { payMethodLabel } from '../lib/payments'
import { useResource } from '../lib/useResource'
import { hoursLeft, rupees, shortDate } from '../lib/format'
import { RULES, cancellationFee, pointsToRupees } from '../lib/rules'
import { useOnReconnect, useSocketEvent, useStore } from '../store/AppStore'
import type { QcCheck, Review } from '../types'

const RETURN_REASONS = ['Item is damaged or not working', 'Different model, storage or specs', 'Missing parts or accessories', 'Condition much worse than the photos']

function nextSlots() {
  const out: string[] = []
  const d = new Date()
  for (let i = 1; i <= 3; i++) {
    const day = new Date(d.getTime() + i * 86400_000).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })
    out.push(`${day}, 10 am – 1 pm`, `${day}, 4 pm – 7 pm`)
  }
  return out
}

export default function OrderDetail() {
  const { id = '' } = useParams()
  const [params] = useSearchParams()
  const { me, refreshMe } = useStore()
  const res = useResource(() => api.order(id), [id])
  const o = res.data
  useSocketEvent<{ orderId: string }>('order:updated', (e) => e.orderId === id && void res.reload())
  useOnReconnect(() => void res.reload())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [rejectOpen, setRejectOpen] = useState(false)
  const [rejectNote, setRejectNote] = useState('')
  const [slot, setSlot] = useState('')
  const [returnOpen, setReturnOpen] = useState(false)
  const [reason, setReason] = useState(RETURN_REASONS[0])
  const [cancelOpen, setCancelOpen] = useState(false)
  const [qcOpen, setQcOpen] = useState(false)
  const [qc, setQc] = useState<QcCheck[]>([])
  const [reviewOpen, setReviewOpen] = useState(false)
  const [stars, setStars] = useState(5)
  const [match, setMatch] = useState<Review['match']>('yes')
  const [text, setText] = useState('')

  if (res.loading) return <Loading />
  if (res.error && res.error.status !== 404) return <ErrorState message={res.error.message} retry={res.reload} />
  if (!o) return <EmptyState icon={<XCircle className="h-10 w-10" />} title="Order not found" action={<Link to="/orders"><Button>My orders</Button></Link>} />
  const l = o.listing
  const isBuyer = o.buyerId === me?.id
  const isSeller = o.sellerId === me?.id
  // Ops may act on orders in their own cities; admins everywhere. The API enforces the same rule.
  const isOps = !!me && (me.roles.includes('admin') || (me.roles.includes('ops') && me.opsCities.includes(o.city ?? '')))

  /** Runs an order action, shows the updated order, and refreshes wallet/points (refunds, payouts). */
  const act = async (fn: () => Promise<ApiOrder | unknown>) => {
    setBusy(true)
    setError('')
    try {
      await fn()
      await res.reload()
      void refreshMe().catch(() => undefined)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const setStatus = (input: Parameters<typeof api.setOrderStatus>[1]) => act(() => api.setOrderStatus(o.id, input))
  const total = o.price + o.protectionFee + o.deliveryFee - pointsToRupees(o.pointsUsed)
  const windowLeft = o.deliveredAt ? hoursLeft(o.deliveredAt, RULES.guaranteeDays * 24) : 0
  const canCancel = isBuyer && ['placed', 'pickup_scheduled', 'picked_up', 'qc_passed'].includes(o.status)
  const cancelFee = ['picked_up', 'qc_passed', 'out_for_delivery'].includes(o.status) ? cancellationFee(o.price) : 0

  // Ops actions advance the managed flow (pickup, quality check, delivery, returns).
  const opsStep: { label: string; run: () => void } | null =
    o.status === 'pickup_scheduled'
      ? { label: 'Mark picked up', run: () => void setStatus({ status: 'picked_up' }) }
      : o.status === 'picked_up'
        ? { label: 'Run quality check', run: () => { setQc(o.qc ?? []); setQcOpen(true) } }
        : o.status === 'qc_passed'
          ? { label: 'Send out for delivery', run: () => void setStatus({ status: 'out_for_delivery' }) }
          : o.status === 'out_for_delivery'
            ? { label: 'Mark delivered', run: () => void setStatus({ status: 'delivered' }) }
            : o.status === 'return_requested'
              ? { label: 'Collect return', run: () => void setStatus({ status: 'return_picked_up' }) }
              : o.status === 'return_picked_up'
                ? { label: 'Approve return & refund', run: () => void setStatus({ status: 'refunded' }) }
                : o.status === 'placed' && !isSeller
                  ? { label: 'Schedule pickup for the seller', run: () => void setStatus({ status: 'pickup_scheduled', slot: nextSlots()[0] }) }
                  : null

  return (
    <div className="mx-auto max-w-3xl">
      {params.get('new') && o.status === 'placed' && (
        <div className="mb-4 flex items-center gap-3 rounded-2xl bg-brand-50 p-4 text-brand-900">
          <PartyPopper className="h-6 w-6 shrink-0 text-brand-700" />
          <p className="text-sm">
            <strong>Order placed.</strong> Your money is held safely. We’ll pick the item up, check it and deliver it in 2–3 days.
          </p>
        </div>
      )}
      <PageTitle title={`Order #${o.id.slice(-6).toUpperCase()}`} subtitle={`Placed ${shortDate(o.createdAt)}`} action={<Badge tone="accent">{STATUS_LABEL[o.status]}</Badge>} />

      <div className="grid gap-4 md:grid-cols-[1fr_1fr]">
        <div className="space-y-4">
          {l && (
            <Card className="flex gap-3">
              <ItemImage listing={l} className="h-20 w-20 shrink-0 rounded-xl" />
              <div>
                <Link to={`/item/${l.id}`} className="font-semibold hover:underline">
                  {l.title}
                </Link>
                <p className="text-sm text-stone-600">
                  {isBuyer ? `Seller: ${o.seller?.name ?? ''}` : `Buyer: ${o.buyer?.name ?? ''}`}
                </p>
              </div>
            </Card>
          )}

          {/* Role-specific next step */}
          {isSeller && o.status === 'placed' && (
            <Card className="space-y-3 border-accent-500 bg-accent-100/40">
              <p className="font-semibold">Your item sold! Choose a pickup slot</p>
              <p className="text-sm text-stone-600">Keep the item, charger and accessories ready. Our partner will check it against your listing before taking it.</p>
              <select className={inputCls} value={slot} onChange={(e) => setSlot(e.target.value)} aria-label="Pickup slot">
                <option value="">Select a slot</option>
                {nextSlots().map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
              {!me?.bankAdded && (
                <p className="text-sm text-accent-700">
                  Add your bank account to receive {rupees(o.price)}. <Link to="/account" className="font-semibold underline">Add now</Link>
                </p>
              )}
              <Button disabled={!slot || busy} onClick={() => void setStatus({ status: 'pickup_scheduled', slot })}>
                Confirm pickup slot
              </Button>
            </Card>
          )}
          {isSeller && ['pickup_scheduled', 'picked_up', 'qc_passed', 'out_for_delivery', 'delivered'].includes(o.status) && (
            <Card className="text-sm">
              You’ll receive <strong>{rupees(o.feePaidBySeller ? o.price - o.protectionFee : o.price)}</strong> (0% commission{o.feePaidBySeller ? ', after the buyer protection you chose to cover' : ''}) {o.status === 'delivered' ? `in about ${windowLeft} h, when the buyer’s guarantee ends` : 'after delivery and the 3-day guarantee'}.
            </Card>
          )}
          {isBuyer && o.status === 'delivered' && (
            <Card className="space-y-3 border-brand-500">
              <p className="font-semibold">Is everything as described?</p>
              <p className="text-sm text-stone-600">
                You have <strong>{windowLeft} h</strong> left in your {RULES.guaranteeDays}-day guarantee. If the item is significantly different from the listing, request a return.
              </p>
              <div className="grid grid-cols-2 gap-2">
                <Button disabled={busy} onClick={() => void act(() => api.confirmReceived(o.id))}>
                  <CheckCircle2 className="h-4 w-4" /> All good
                </Button>
                <Button variant="secondary" onClick={() => setReturnOpen(true)}>
                  <RotateCcw className="h-4 w-4" /> Request return
                </Button>
              </div>
            </Card>
          )}
          {isBuyer && o.status === 'completed' && !o.reviewed && (
            <Card className="flex items-center justify-between gap-3">
              <p className="text-sm">How was the item and the seller? Earn {RULES.points.review} points.</p>
              <Button size="sm" onClick={() => setReviewOpen(true)}>
                <Star className="h-4 w-4" /> Review
              </Button>
            </Card>
          )}

          {o.qc && ['qc_passed', 'qc_failed', 'out_for_delivery', 'delivered', 'completed', 'return_requested', 'return_picked_up', 'refunded'].includes(o.status) && (
            <Card>
              <p className="mb-2 flex items-center gap-2 font-semibold">
                <ClipboardCheck className="h-5 w-5 text-brand-700" /> Quality check report
              </p>
              <ul className="space-y-1.5 text-sm">
                {o.qc.map((c) => (
                  <li key={c.item} className="flex items-start gap-2">
                    {c.pass ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" /> : <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />}
                    <span>
                      {c.item}
                      {c.note && <span className="block text-xs text-stone-500">{c.note}</span>}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <Card>
            <p className="mb-2 font-semibold">Payment</p>
            <Row label="Item" value={rupees(o.price)} />
            <Row label="Buyer protection" value={o.feePaidBySeller ? 'Paid by seller' : rupees(o.protectionFee)} />
            <Row label="Pickup, QC & delivery" value={rupees(o.deliveryFee)} />
            {o.pointsUsed > 0 && <Row label={`Points (${o.pointsUsed})`} value={`−${rupees(pointsToRupees(o.pointsUsed))}`} />}
            {o.walletUsed > 0 && <Row label="Wallet" value={`incl. ${rupees(o.walletUsed)}`} />}
            {o.cancellationFee ? <Row label="Cancellation fee" value={rupees(o.cancellationFee)} /> : null}
            <Row strong label="Paid" value={rupees(total)} />
            <p className="mt-2 text-xs text-stone-500">
              {payMethodLabel(o.payMethod)} · deliver to: {o.address}
            </p>
          </Card>

          <FormError error={error} />
          {canCancel && (
            <Button variant="danger" className="w-full" disabled={busy} onClick={() => setCancelOpen(true)}>
              Cancel order
            </Button>
          )}
        </div>

        <div className="space-y-4">
          <Card>
            <p className="mb-3 font-semibold">Tracking</p>
            <OrderTimeline order={o} />
          </Card>
          {opsStep && isOps && (
            <Card className="border-dashed bg-stone-50">
              <p className="mb-1 flex items-center gap-1.5 text-sm font-semibold">
                <Wrench className="h-4 w-4" /> Ops action
              </p>
              <p className="mb-3 text-xs text-stone-500">Advance this order in the managed flow.</p>
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" size="sm" disabled={busy} onClick={opsStep.run}>
                  {opsStep.label}
                </Button>
                {o.status === 'return_picked_up' && (
                  <Button variant="danger" size="sm" disabled={busy} onClick={() => setRejectOpen(true)}>
                    Reject return
                  </Button>
                )}
              </div>
            </Card>
          )}
        </div>
      </div>

      <Sheet open={returnOpen} onClose={() => setReturnOpen(false)} title="Request a return">
        <p className="mb-3 text-sm text-stone-600">Returns are accepted within {RULES.guaranteeDays} days of delivery if the item is significantly different from the listing. We pick it up for free and refund you in full.</p>
        <div className="space-y-2">
          {RETURN_REASONS.map((r) => (
            <label key={r} className={clsx('flex items-center gap-2 rounded-xl border p-3 text-sm', reason === r ? 'border-brand-600 bg-brand-50' : 'border-stone-200')}>
              <input type="radio" checked={reason === r} onChange={() => setReason(r)} className="accent-brand-700" /> {r}
            </label>
          ))}
        </div>
        <p className="mt-3 text-xs text-stone-500">Changed your mind? Returns for a change of mind aren’t covered.</p>
        <Button
          className="mt-4 w-full"
          disabled={busy}
          onClick={() => {
            setReturnOpen(false)
            void act(() => api.requestReturn(o.id, reason))
          }}
        >
          Submit return request
        </Button>
      </Sheet>

      <Sheet open={cancelOpen} onClose={() => setCancelOpen(false)} title="Cancel this order?">
        <p className="text-sm text-stone-700">
          {cancelFee
            ? `The item has already been picked up, so a cancellation fee of ${rupees(cancelFee)} applies. You’ll get ${rupees(total - cancelFee)} back.`
            : `You’ll get the full ${rupees(total)} back.`}
        </p>
        <div className="mt-4 grid grid-cols-2 gap-2">
          <Button variant="secondary" onClick={() => setCancelOpen(false)}>
            Keep order
          </Button>
          <Button
            variant="danger"
            disabled={busy}
            onClick={() => {
              setCancelOpen(false)
              void act(() => api.cancelOrder(o.id))
            }}
          >
            Cancel order
          </Button>
        </div>
      </Sheet>

      <Sheet open={qcOpen} onClose={() => setQcOpen(false)} title="Quality check">
        <p className="mb-3 text-sm text-stone-600">Tick each check that matches the listing. Any failed check cancels the order with a full refund.</p>
        <ul className="space-y-2">
          {qc.map((c, i) => (
            <li key={c.item} className="flex items-center justify-between gap-2 rounded-xl border border-stone-200 p-3 text-sm">
              {c.item}
              <div className="flex gap-1">
                {[true, false].map((v) => (
                  <button
                    key={String(v)}
                    onClick={() => setQc(qc.map((x, j) => (j === i ? { ...x, pass: v } : x)))}
                    className={clsx('rounded-lg px-2.5 py-1 text-xs font-semibold', c.pass === v ? (v ? 'bg-brand-600 text-white' : 'bg-red-600 text-white') : 'bg-stone-100')}
                  >
                    {v ? 'Pass' : 'Fail'}
                  </button>
                ))}
              </div>
            </li>
          ))}
        </ul>
        <Button
          className="mt-4 w-full"
          disabled={busy}
          onClick={() => {
            setQcOpen(false)
            void setStatus({ status: 'qc', checks: qc })
          }}
        >
          Submit report
        </Button>
      </Sheet>

      <Sheet open={reviewOpen} onClose={() => setReviewOpen(false)} title="Review your purchase">
        <div className="mb-3 flex justify-center gap-1">
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} onClick={() => setStars(n)} aria-label={`${n} stars`}>
              <Star className={clsx('h-8 w-8', n <= stars ? 'fill-accent-500 text-accent-500' : 'text-stone-300')} />
            </button>
          ))}
        </div>
        <p className="mb-1.5 text-sm font-medium">Did the item match the listing?</p>
        <div className="mb-3 grid grid-cols-3 gap-2">
          {(['yes', 'partly', 'no'] as const).map((m) => (
            <button key={m} onClick={() => setMatch(m)} className={clsx('rounded-xl border py-2 text-sm capitalize', match === m ? 'border-brand-600 bg-brand-50' : 'border-stone-200')}>
              {m}
            </button>
          ))}
        </div>
        <textarea className={inputCls} rows={3} placeholder="What should other buyers know?" value={text} onChange={(e) => setText(e.target.value)} aria-label="Review text" />
        <Button
          className="mt-4 w-full"
          disabled={text.trim().length < 5 || busy}
          onClick={() => {
            setReviewOpen(false)
            void act(() => api.addReview(o.id, { stars, match, text: text.trim() }))
          }}
        >
          Post review (+{RULES.points.review} points)
        </Button>
      </Sheet>
      <Sheet open={rejectOpen} onClose={() => setRejectOpen(false)} title="Reject return">
        <p className="mb-3 text-sm text-stone-600">The item matched the listing after inspection. The seller is paid and the item goes back to the buyer. Say why; the buyer sees this note.</p>
        <textarea className={inputCls} rows={3} value={rejectNote} onChange={(e) => setRejectNote(e.target.value)} aria-label="Reason" />
        <Button
          variant="danger"
          className="mt-4 w-full"
          disabled={rejectNote.trim().length < 3 || busy}
          onClick={() => {
            setRejectOpen(false)
            void setStatus({ status: 'return_rejected', note: rejectNote.trim() })
          }}
        >
          Reject return
        </Button>
      </Sheet>
    </div>
  )
}
