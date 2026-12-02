import { io } from 'socket.io-client'
import type { Socket } from 'socket.io-client'
import { API_URL } from './api'

/**
 * Live updates from the API: `order:updated` and `thread:updated` arrive in the user's own room, and
 * `message` arrives for a chat after `thread:join`. REST stays the source of truth, so after a
 * reconnect pages simply refetch.
 */
export function connectSocket(token: string): Socket {
  const base = new URL(API_URL, window.location.origin)
  return io(base.origin, {
    path: `${base.pathname.replace(/\/$/, '')}/socket.io`,
    auth: { token },
    transports: ['websocket', 'polling'],
  })
}
