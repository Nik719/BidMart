import { Check, ShieldAlert, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import { ItemImage } from '../components/ItemImage'
import { STATUS_LABEL } from '../components/OrderTimeline'
import { Badge, Button, Card, EmptyState, PageTitle } from '../components/ui'
import { rupees, timeAgo } from '../lib/format'
import { useStore } from '../store/AppStore'

export default function Ops() {
  const { state, me, user, listing, moderateListing } = useStore()
  if (!me.isAdmin)
    return <EmptyState icon={<ShieldAlert className="h-10 w-10" />} title="Ops team only" text="Switch to the Ops team in Account → Demo controls." action={<Link to="/account"><Button>Go to account</Button></Link>} />

  const queue = state.listings.filter((l) => l.status === 'pending_review')
  const active = state.orders.filter((o) => !['completed', 'refunded', 'cancelled', 'qc_failed'].includes(o.status))
  const counts = {
    'Waiting for pickup': active.filter((o) => ['placed', 'pickup_scheduled'].includes(o.status)).length,
    'In quality check': active.filter((o) => o.status === 'picked_up').length,
    'Out for delivery': active.filter((o) => ['qc_passed', 'out_for_delivery'].includes(o.status)).length,
    'In guarantee window': active.filter((o) => o.status === 'delivered').length,
    Returns: active.filter((o) => o.status.startsWith('return')).length,
  }

  return (
    <div className="space-y-6">
      <PageTitle title="Ops console" subtitle="Review new listings and move orders through pickup, quality check and delivery." />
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
        {queue.length === 0 ? (
          <p className="text-sm text-stone-500">All caught up.</p>
        ) : (
          <ul className="space-y-3">
            {queue.map((l) => (
              <li key={l.id} className="flex gap-3 rounded-2xl border border-stone-200 bg-white p-3">
                <ItemImage listing={l} className="h-20 w-20 shrink-0 rounded-xl" />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{l.title}</p>
                  <p className="text-sm">
                    {rupees(l.price)} · {user(l.sellerId)?.name} · {timeAgo(l.createdAt)}
                  </p>
                  <p className="line-clamp-2 text-xs text-stone-600">{l.description}</p>
                  <p className="mt-1 text-xs text-stone-500">Check: real photos, no text or contact details on photos, fair price, allowed item.</p>
                </div>
                <div className="flex flex-col gap-2">
                  <Button size="sm" onClick={() => moderateListing(l.id, true)}>
                    <Check className="h-4 w-4" /> Approve
                  </Button>
                  <Button size="sm" variant="danger" onClick={() => moderateListing(l.id, false)}>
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
        {active.length === 0 ? (
          <p className="text-sm text-stone-500">No active orders. Place one as the demo buyer to see it here.</p>
        ) : (
          <ul className="divide-y divide-stone-200 overflow-hidden rounded-2xl border border-stone-200 bg-white">
            {active.map((o) => (
              <li key={o.id}>
                <Link to={`/orders/${o.id}`} className="flex items-center justify-between gap-3 p-3 hover:bg-stone-50">
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">{listing(o.listingId)?.title}</span>
                    <span className="text-xs text-stone-500">
                      #{o.id.slice(-6).toUpperCase()} · {rupees(o.price)} · {o.pickupSlot ?? 'no pickup slot yet'}
                    </span>
                  </span>
                  <Badge tone="accent">{STATUS_LABEL[o.status]}</Badge>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
