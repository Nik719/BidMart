import clsx from 'clsx'
import { Check } from 'lucide-react'
import { shortDate } from '../lib/format'
import type { Order, OrderStatus } from '../types'

export const STATUS_LABEL: Record<OrderStatus, string> = {
  placed: 'Order placed',
  pickup_scheduled: 'Pickup scheduled',
  picked_up: 'Picked up from seller',
  qc_passed: 'Quality check passed',
  qc_failed: 'Quality check failed',
  out_for_delivery: 'Out for delivery',
  delivered: 'Delivered',
  return_requested: 'Return requested',
  return_picked_up: 'Return picked up',
  refunded: 'Refunded',
  completed: 'Completed',
  cancelled: 'Cancelled',
}

const HAPPY_PATH: OrderStatus[] = ['placed', 'pickup_scheduled', 'picked_up', 'qc_passed', 'out_for_delivery', 'delivered', 'completed']

export function OrderTimeline({ order }: { order: Order }) {
  const offPath = !HAPPY_PATH.includes(order.status)
  const steps: { status: OrderStatus; at?: string; note?: string; done: boolean; current: boolean }[] = offPath
    ? order.events.map((e, i) => ({ ...e, done: true, current: i === order.events.length - 1 }))
    : HAPPY_PATH.map((st) => {
        const ev = [...order.events].reverse().find((e) => e.status === st)
        return { status: st, at: ev?.at, note: ev?.note, done: !!ev, current: st === order.status }
      })
  return (
    <ol className="relative space-y-4">
      {steps.map((s, i) => (
        <li key={`${s.status}-${i}`} className="flex gap-3">
          <div className="flex flex-col items-center">
            <span
              className={clsx(
                'flex h-6 w-6 items-center justify-center rounded-full border-2',
                s.done ? 'border-brand-600 bg-brand-600 text-white' : 'border-stone-300 bg-white',
                s.current && 'ring-4 ring-brand-100',
                (s.status === 'qc_failed' || s.status === 'cancelled') && 'border-red-500 bg-red-500',
              )}
            >
              {s.done && <Check className="h-3.5 w-3.5" />}
            </span>
            {i < steps.length - 1 && <span className={clsx('mt-1 w-0.5 flex-1', s.done ? 'bg-brand-200' : 'bg-stone-200')} />}
          </div>
          <div className="pb-1">
            <p className={clsx('text-sm font-semibold', !s.done && 'text-stone-400')}>{STATUS_LABEL[s.status]}</p>
            {s.at && <p className="text-xs text-stone-500">{shortDate(s.at)}</p>}
            {s.note && <p className="text-xs text-stone-600">{s.note}</p>}
          </div>
        </li>
      ))}
    </ol>
  )
}
