// Required env: JWT_SECRET (shared with REST auth), CORS_ORIGINS
import type { Server as HttpServer } from 'node:http'
import { Server } from 'socket.io'
import { corsOrigins } from '../config/env'
import { logger } from '../lib/logger'
import { userFromToken } from '../middleware/auth'
import { Thread } from '../models'

/**
 * Live updates for chat, offers and order status. Every user joins `user:<id>` on connect; a client
 * joins `thread:<id>` after we check it is the thread's buyer or seller. REST stays the source of
 * truth: sockets only push what REST already wrote, so a dropped socket just means a refetch.
 */
let io: Server | undefined

export function attachSockets(server: HttpServer): Server {
  io = new Server(server, { cors: { origin: corsOrigins, credentials: true } })

  io.use(async (socket, next) => {
    try {
      const user = await userFromToken(socket.handshake.auth?.token as string | undefined)
      if (!user) return next(new Error('unauthorized'))
      socket.data.userId = user.id
      next()
    } catch {
      next(new Error('unauthorized'))
    }
  })

  io.on('connection', (socket) => {
    const userId = socket.data.userId as string
    void socket.join(`user:${userId}`)
    socket.on('thread:join', async (threadId: unknown, ack?: (ok: boolean) => void) => {
      const ok = typeof threadId === 'string' && /^[a-f\d]{24}$/.test(threadId) && !!(await Thread.exists({ _id: threadId, $or: [{ buyerId: userId }, { sellerId: userId }] }))
      if (ok) void socket.join(`thread:${threadId}`)
      ack?.(ok)
    })
    socket.on('thread:leave', (threadId: unknown) => typeof threadId === 'string' && void socket.leave(`thread:${threadId}`))
  })

  logger.info('Socket.IO attached')
  return io
}

/** Safe to call when sockets are not attached (tests, scripts): it does nothing. */
export function emitToThread(threadId: string, event: string, payload: unknown) {
  io?.to(`thread:${threadId}`).emit(event, payload)
}

export function emitToUsers(userIds: string[], event: string, payload: unknown) {
  if (!io || userIds.length === 0) return
  io.to(userIds.map((id) => `user:${id}`)).emit(event, payload)
}

export async function closeSockets() {
  await io?.close()
  io = undefined
}
