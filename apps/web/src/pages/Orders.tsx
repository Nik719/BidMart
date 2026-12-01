import clsx from 'clsx'
import { Package } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ItemImage } from '../components/ItemImage'
import { STATUS_LABEL } from '../components/OrderTimeline'
import { Badge, Button, EmptyState, PageTitle } from '../components/ui'
import { rupees, timeAgo } from '../lib/format'
import { useStore } from '../store/AppStore'

export default function Orders() {
  const { state, me, listing } = useStore()
  const [tab, setTab] = useState<'bought' | 'sold'>('bought')
  const orders = state.orders
    .filter((o) => (tab === 'bought' ? o.buyerId === me.id : o.sellerId === me.id))
    .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt))

  return (
    <div className="mx-auto max-w-2xl">
      <PageTitle title="Orders" />
      <div className="mb-4 inline-flex rounded-xl bg-stone-100 p-1">
        {(['bought', 'sold'] as const).map((t) => (
          <button key={t} onClick={() => setTab(t)} className={clsx('rounded-lg px-4 py-1.5 text-sm font-medium', tab === t ? 'bg-white shadow-sm' : 'text-stone-600')}>
            {t === 'bought' ? 'Buying' : 'Selling'}
          </button>
        ))}
      </div>
      {orders.length === 0 ? (
        <EmptyState
          icon={<Package className="h-10 w-10" />}
          title={tab === 'bought' ? 'No orders yet' : 'No sales yet'}
          text={tab === 'bought' ? 'Items you buy will appear here with live pickup and delivery status.' : 'When someone buys your item, you’ll schedule the pickup here.'}
          action={<Link to={tab === 'bought' ? '/browse' : '/sell'}><Button>{tab === 'bought' ? 'Browse items' : 'List an item'}</Button></Link>}
        />
      ) : (
        <ul className="space-y-3">
          {orders.map((o) => {
            const l = listing(o.listingId)
            return (
              <li key={o.id}>
                <Link to={`/orders/${o.id}`} className="flex gap-3 rounded-2xl border border-stone-200 bg-white p-3 hover:shadow-sm">
                  {l && <ItemImage listing={l} className="h-16 w-16 shrink-0 rounded-xl" />}
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{l?.title}</p>
                    <p className="text-sm text-stone-600">
                      {rupees(o.price)} · {timeAgo(o.createdAt)}
                    </p>
                    <Badge tone={['refunded', 'cancelled', 'qc_failed'].includes(o.status) ? 'red' : o.status === 'completed' ? 'brand' : 'accent'} className="mt-1">
                      {STATUS_LABEL[o.status]}
                    </Badge>
                  </div>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
