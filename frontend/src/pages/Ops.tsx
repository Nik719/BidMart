import { Check, ShieldAlert, X } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ItemImage } from '../components/ItemImage'
import { STATUS_LABEL } from '../components/OrderTimeline'
import { Badge, Button, Card, EmptyState, ErrorState, FormError, inputCls, Loading, PageTitle } from '../components/ui'
import { api } from '../lib/api'
import { rupees, timeAgo } from '../lib/format'
import { useResource } from '../lib/useResource'
import { useSocketEvent, useStore } from '../store/AppStore'
import type { Donation } from '../types'

const DONATION_NEXT: Record<Donation['status'], string> = { listed: 'Assign NGO', assigned: 'Mark collected', collected: 'NGO confirmed receipt', confirmed: '' }

export default function Ops() {
  const { me, cities } = useStore()
  const isAdmin = !!me?.roles.includes('admin')
  const myCities = isAdmin ? cities : cities.filter((c) => me?.opsCities.includes(c.id))
  // '' = every city I operate in (the API limits ops staff to their own cities).
  const [city, setCity] = useState('')
  const staff = !!me?.isAdmin
  const listings = useResource(staff ? () => api.opsListings(city || undefined) : null, [city, staff])
  const orders = useResource(staff ? () => api.opsOrders(city || undefined) : null, [city, staff])
  const donations = useResource(staff ? () => api.opsDonations(city || undefined) : null, [city, staff])
  useSocketEvent('order:updated', () => void orders.reload())
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')

  if (!staff)
    return <EmptyState icon={<ShieldAlert className="h-10 w-10" />} title="Ops team only" text="Sign in with an ops or admin account to use the console." action={<Link to="/account"><Button>Go to account</Button></Link>} />

  const run = async (id: string, fn: () => Promise<unknown>, after: () => Promise<void>) => {
    setBusy(id)
    setError('')
    try {
      await fn()
      await after()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy('')
    }
  }

  const queue = listings.data?.items ?? []
  const active = orders.data?.items ?? []
  const counts = {
    'Waiting for pickup': active.filter((o) => ['placed', 'pickup_scheduled'].includes(o.status)).length,
    'In quality check': active.filter((o) => o.status === 'picked_up').length,
    'Out for delivery': active.filter((o) => ['qc_passed', 'out_for_delivery'].includes(o.status)).length,
    'In guarantee window': active.filter((o) => o.status === 'delivered').length,
    Returns: active.filter((o) => o.status.startsWith('return')).length,
  }
  const cityName = (id?: string) => cities.find((c) => c.id === id)?.name ?? id

  return (
    <div className="space-y-6">
      <PageTitle
        title="Ops console"
        subtitle="Review new listings and move orders through pickup, quality check and delivery."
        action={
          myCities.length > 1 && (
            <select value={city} onChange={(e) => setCity(e.target.value)} className={`${inputCls} w-44`} aria-label="City">
              <option value="">{isAdmin ? 'All cities' : 'All my cities'}</option>
              {myCities.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )
        }
      />
      <FormError error={error} />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {Object.entries(counts).map(([k, v]) => (
          <Card key={k} className="p-3">
            <p className="text-2xl font-extrabold">{v}</p>
            <p className="text-xs text-stone-500">{k}</p>
          </Card>
        ))}
      </div>

      <section>
        <h2 className="mb-2 font-bold">Listings to review ({queue.length})</h2>
        {listings.loading ? (
          <Loading />
        ) : listings.error ? (
          <ErrorState message={listings.error.message} retry={listings.reload} />
        ) : queue.length === 0 ? (
          <p className="text-sm text-stone-500">All caught up.</p>
        ) : (
          <ul className="space-y-3">
            {queue.map((l) => (
              <li key={l.id} className="flex gap-3 rounded-2xl border border-stone-200 bg-white p-3">
                <Link to={`/item/${l.id}`}>
                  <ItemImage listing={l} className="h-20 w-20 shrink-0 rounded-xl" />
                </Link>
                <div className="min-w-0 flex-1">
                  <Link to={`/item/${l.id}`} className="font-semibold hover:underline">
                    {l.title}
                  </Link>
                  <p className="text-sm">
                    {rupees(l.price)} · {l.area}, {cityName(l.city)} · {l.photos.length} photo{l.photos.length === 1 ? '' : 's'} · {timeAgo(l.createdAt)}
                  </p>
                  <p className="line-clamp-2 text-xs text-stone-600">{l.description}</p>
                  <p className="mt-1 text-xs text-stone-500">Check: real photos, no text or contact details on photos, fair price, allowed item.</p>
                </div>
                <div className="flex flex-col gap-2">
                  <Button size="sm" disabled={!!busy} onClick={() => void run(l.id, () => api.moderateListing(l.id, true), listings.reload)}>
                    <Check className="h-4 w-4" /> Approve
                  </Button>
                  <Button size="sm" variant="danger" disabled={!!busy} onClick={() => void run(l.id, () => api.moderateListing(l.id, false, 'Does not meet listing rules'), listings.reload)}>
                    <X className="h-4 w-4" /> Reject
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2 className="mb-2 font-bold">Active orders ({active.length})</h2>
        {orders.loading ? (
          <Loading />
        ) : orders.error ? (
          <ErrorState message={orders.error.message} retry={orders.reload} />
        ) : active.length === 0 ? (
          <p className="text-sm text-stone-500">No active orders.</p>
        ) : (
          <ul className="divide-y divide-stone-200 overflow-hidden rounded-2xl border border-stone-200 bg-white">
            {active.map((o) => (
              <li key={o.id}>
                <Link to={`/orders/${o.id}`} className="flex items-center justify-between gap-3 p-3 hover:bg-stone-50">
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">{o.listing?.title}</span>
                    <span className="text-xs text-stone-500">
                      #{o.id.slice(-6).toUpperCase()} · {cityName(o.city)} · {rupees(o.price)} · {o.pickupSlot ?? 'no pickup slot yet'}
                    </span>
                  </span>
                  <Badge tone="accent">{STATUS_LABEL[o.status]}</Badge>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2 className="mb-2 font-bold">Donations in progress ({donations.data?.items.length ?? 0})</h2>
        {donations.loading ? (
          <Loading />
        ) : donations.error ? (
          <ErrorState message={donations.error.message} retry={donations.reload} />
        ) : !donations.data?.items.length ? (
          <p className="text-sm text-stone-500">No open donations.</p>
        ) : (
          <ul className="divide-y divide-stone-200 overflow-hidden rounded-2xl border border-stone-200 bg-white">
            {donations.data.items.map((d) => (
              <li key={d.id} className="flex items-center justify-between gap-3 p-3">
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">{d.title}</span>
                  <span className="text-xs text-stone-500">
                    {typeof d.ngoId === 'object' ? d.ngoId.name : 'NGO'} · {cityName(d.city)} · {d.status} · {timeAgo(d.createdAt)}
                  </span>
                </span>
                <Button size="sm" variant="secondary" disabled={!!busy} onClick={() => void run(d.id, () => api.advanceDonation(d.id), donations.reload)}>
                  {DONATION_NEXT[d.status]}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
