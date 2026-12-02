import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { io as connect } from 'socket.io-client'
import type { Socket } from 'socket.io-client'
import { afterAll, describe, expect, it } from 'vitest'
import { Ngo } from '../src/models'
import { attachSockets, closeSockets } from '../src/realtime/socket'
import { api, app, balance, liveListing, login, ops, seller, useDb } from './helpers'

useDb()

const server = createServer(app)
attachSockets(server)
const url = new Promise<string>((resolve) => server.listen(0, () => resolve(`http://localhost:${(server.address() as AddressInfo).port}`)))
const sockets: Socket[] = []
afterAll(async () => {
  sockets.forEach((s) => s.close())
  await closeSockets()
  server.close()
})

const open = async (token?: string) => {
  const s = connect(await url, { auth: { token }, transports: ['websocket'], reconnection: false })
  sockets.push(s)
  return s
}

describe('Socket.IO', () => {
  it('pushes new chat messages to thread members only', async () => {
    const s = await seller()
    const b = await login()
    const outsider = await login()
    const listingId = await liveListing(s, await ops())
    const t = await api().post('/threads').set(b.auth).send({ listingId }).expect(201)

    const sellerSocket = await open(s.token)
    const outsiderSocket = await open(outsider.token)
    expect(await new Promise((r) => sellerSocket.emit('thread:join', t.body.id, r))).toBe(true)
    expect(await new Promise((r) => outsiderSocket.emit('thread:join', t.body.id, r))).toBe(false)

    const got = new Promise<{ text: string }>((r) => sellerSocket.once('message', r))
    await api().post(`/threads/${t.body.id}/messages`).set(b.auth).send({ text: 'Is it available?' }).expect(201)
    expect((await got).text).toBe('Is it available?')
  })

  it('refuses connections without a valid token', async () => {
    const s = await open('bad')
    const err = await new Promise<Error>((r) => s.once('connect_error', r))
    expect(err.message).toBe('unauthorized')
  })
})

describe('donations', () => {
  it('runs listed -> confirmed and gives 100 points, only via ops of that city', async () => {
    const ngo = await Ngo.create({ name: 'Test NGO', city: 'patna', area: 'Kankarbagh', accepts: ['books'], verified: true })
    const u = await login({ city: 'patna' })
    const list = await api().get('/ngos?city=patna').expect(200)
    expect(list.body.items).toHaveLength(1)
    await api().post('/donations').set(u.auth).send({ title: 'Old phone', category: 'phones', ngoId: ngo.id }).expect(400)
    const d = await api().post('/donations').set(u.auth).send({ title: 'Class 10 books', category: 'books', ngoId: ngo.id }).expect(201)

    const blrOps = await ops(['bengaluru'])
    await api().post(`/admin/donations/${d.body.id}/advance`).set(blrOps.auth).expect(404)
    const patnaOps = await ops(['patna'])
    for (const status of ['assigned', 'collected', 'confirmed']) {
      const r = await api().post(`/admin/donations/${d.body.id}/advance`).set(patnaOps.auth).expect(200)
      expect(r.body.status).toBe(status)
    }
    expect((await balance(u)).pointsBalance).toBe(100)
  })
})
