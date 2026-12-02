import type { OrderStatus } from './types'

/**
 * Who may move an order from one status to the next. The API enforces this table and the web app
 * can use it to decide which buttons to show, so the two never disagree.
 *
 * Actors: buyer / seller are the order's own parties; ops is a BidMart operator for the order's city.
 */
export type OrderActor = 'buyer' | 'seller' | 'ops' | 'system'

export const ORDER_TRANSITIONS: Record<OrderStatus, Partial<Record<OrderStatus, OrderActor[]>>> = {
  placed: { pickup_scheduled: ['seller', 'ops'], cancelled: ['buyer', 'ops'] },
  pickup_scheduled: { pickup_scheduled: ['seller', 'ops'], picked_up: ['ops'], cancelled: ['buyer', 'ops'] },
  picked_up: { qc_passed: ['ops'], qc_failed: ['ops'], cancelled: ['buyer', 'ops'] },
  qc_passed: { out_for_delivery: ['ops'], cancelled: ['buyer', 'ops'] },
  qc_failed: {},
  out_for_delivery: { delivered: ['ops'], cancelled: ['buyer', 'ops'] },
  delivered: { completed: ['buyer', 'system'], return_requested: ['buyer'] },
  return_requested: { return_picked_up: ['ops'] },
  return_picked_up: { refunded: ['ops'], completed: ['ops'] }, // completed = return rejected after inspection
  refunded: {},
  completed: {},
  cancelled: {},
}

/** Statuses after which the item has left the seller: cancelling now costs a fee. */
export const AFTER_PICKUP: OrderStatus[] = ['picked_up', 'qc_passed', 'out_for_delivery']

/** Statuses where the buyer's money is still held and the order is in progress. */
export const ACTIVE_ORDER_STATUSES: OrderStatus[] = [
  'placed', 'pickup_scheduled', 'picked_up', 'qc_passed', 'out_for_delivery', 'delivered', 'return_requested', 'return_picked_up',
]

export function canTransition(from: OrderStatus, to: OrderStatus, actor: OrderActor): boolean {
  return ORDER_TRANSITIONS[from]?.[to]?.includes(actor) ?? false
}
