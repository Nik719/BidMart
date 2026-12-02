import { Eye, PackagePlus, Zap } from 'lucide-react'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ItemImage } from '../components/ItemImage'
import { isBoosted } from '../components/ListingCard'
import { Badge, Button, EmptyState, ErrorState, Loading, PageTitle } from '../components/ui'
import { api } from '../lib/api'
import { useResource } from '../lib/useResource'
import { rupees, timeAgo } from '../lib/format'
import { RULES } from '../lib/rules'
import { useStore } from '../store/AppStore'

const STATUS: Record<string, { label: string; tone: 'brand' | 'accent' | 'stone' | 'red' }> = {
  pending_review: { label: 'In review', tone: 'accent' },
  live: { label: 'Live', tone: 'brand' },
  reserved: { label: 'Order in progress', tone: 'accent' },
  sold: { label: 'Sold', tone: 'stone' },
  removed: { label: 'Removed', tone: 'red' },
}

export default function MyListings() {
  const { me, refreshMe } = useStore()
  const [params] = useSearchParams()
  const [msg, setMsg] = useState(params.get('new') ? 'Submitted! Your listing is in review and usually goes live within a few hours.' : '')
  const [busy, setBusy] = useState('')
  const res = useResource(() => api.myListings(), [])
  const mine = res.data?.items ?? []
  const points = me?.pointsBalance ?? 0

  const run = async (id: string, fn: () => Promise<unknown>, done: string) => {
    setBusy(id)
    try {
      await fn()
      setMsg(done)
      await Promise.all([res.reload(), refreshMe()])
    } catch (e) {
      setMsg((e as Error).message)
    } finally {
      setBusy('')
    }
  }

  return (
    <div className="mx-auto max-w-3xl">
      <PageTitle
        title="My listings"
        subtitle={`${points} points · a 7-day boost costs ${RULES.points.boostCost}${res.data ? ` · ${Math.max(0, res.data.freePerMonth - res.data.usedThisMonth)} free listings left this month` : ''}`}
        action={<Link to="/sell"><Button size="sm"><PackagePlus className="h-4 w-4" /> New</Button></Link>}
      />
      {msg && <p className="mb-4 rounded-2xl bg-brand-50 p-3 text-sm text-brand-900">{msg}</p>}
      {res.loading ? (
        <Loading />
      ) : res.error ? (
        <ErrorState message={res.error.message} retry={res.reload} />
      ) : mine.length === 0 ? (
        <EmptyState icon={<PackagePlus className="h-10 w-10" />} title="You haven’t listed anything yet" text="Listing is free and you keep 100% of the price." action={<Link to="/sell"><Button>Sell an item</Button></Link>} />
      ) : (
        <ul className="space-y-3">
          {mine.map((l) => {
            const s = STATUS[l.status]
            const n = l.newOffers
            return (
              <li key={l.id} className="flex gap-3 rounded-2xl border border-stone-200 bg-white p-3">
                <Link to={`/item/${l.id}`}>
                  <ItemImage listing={l} className="h-20 w-20 shrink-0 rounded-xl" />
                </Link>
                <div className="min-w-0 flex-1">
                  <Link to={`/item/${l.id}`} className="block truncate font-semibold hover:underline">
                    {l.title}
                  </Link>
                  <p className="text-sm">{rupees(l.price)}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                    <Badge tone={s.tone}>{s.label}</Badge>
                    {isBoosted(l) && (
                      <Badge tone="accent">
                        <Zap className="h-3 w-3" /> Boosted
                      </Badge>
                    )}
                    {n > 0 && <Badge tone="sky">{n} new offer{n > 1 ? 's' : ''}</Badge>}
                    <span className="flex items-center gap-1 text-stone-500">
                      <Eye className="h-3 w-3" /> {l.views} · {timeAgo(l.createdAt)}
                    </span>
                  </div>
                </div>
                <div className="flex flex-col justify-center gap-1.5 self-center">
                  {l.status === 'live' && !isBoosted(l) && (
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={points < RULES.points.boostCost || !!busy}
                      onClick={() => void run(l.id, () => api.boostListing(l.id), `Boosted “${l.title}” for ${RULES.points.boostDays} days.`)}
                    >
                      <Zap className="h-4 w-4" /> Boost
                    </Button>
                  )}
                  {(l.status === 'live' || l.status === 'pending_review') && (
                    <Button size="sm" variant="ghost" disabled={!!busy} onClick={() => void run(l.id, () => api.removeListing(l.id), `Removed “${l.title}”.`)}>
                      Remove
                    </Button>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
