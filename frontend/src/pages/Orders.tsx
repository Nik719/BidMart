import clsx from 'clsx'
import { Package } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ItemImage } from '../components/ItemImage'
import { STATUS_LABEL } from '../components/OrderTimeline'
import { Badge, Button, EmptyState, ErrorState, Loading, PageTitle } from '../components/ui'
import { api } from '../lib/api'
import { rupees, timeAgo } from '../lib/format'
import { useResource } from '../lib/useResource'
import { useOnReconnect, useSocketEvent } from '../store/AppStore'

export default function Orders() {
  const [tab, setTab] = useState<'bought' | 'sold'>('bought')
  const res = useResource(() => api.myOrders(tab === 'bought' ? 'buyer' : 'seller'), [tab])
  useSocketEvent('order:updated', () => void res.reload())
  useOnReconnect(() => void res.reload())
  const orders = res.data?.items ?? []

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
      {res.loading ? (
        <Loading />
      ) : res.error ? (
        <ErrorState message={res.error.message} retry={res.reload} />
      ) : orders.length === 0 ? (
        <EmptyState
          icon={<Package className="h-10 w-10" />}
          title={tab === 'bought' ? 'No orders yet' : 'No sales yet'}
          text={tab === 'bought' ? 'Items you buy will appear here with live pickup and delivery status.' : 'When someone buys your item, you’ll schedule the pickup here.'}
          action={<Link to={tab === 'bought' ? '/browse' : '/sell'}><Button>{tab === 'bought' ? 'Browse items' : 'List an item'}</Button></Link>}
        />
      ) : (
        <ul className="space-y-3">
          {orders.map((o) => {
            const l = o.listing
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
