import clsx from 'clsx'
import { ChevronLeft, Info, MessageCircle, Send, ShieldAlert, Tag } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ItemImage } from '../components/ItemImage'
import { Button, EmptyState, ErrorState, FormError, inputCls, Loading, PageTitle, Sheet } from '../components/ui'
import { api, withAt } from '../lib/api'
import type { ApiMessage } from '../lib/api'
import { rupees, timeAgo } from '../lib/format'
import { useResource } from '../lib/useResource'
import { useOnReconnect, useSocketEvent, useStore } from '../store/AppStore'

export function ChatList() {
  const { me } = useStore()
  // Sorted by latest message on the server. Any change to one of my chats refetches the list.
  const res = useResource(() => api.threads(), [])
  useSocketEvent('thread:updated', () => void res.reload())
  useOnReconnect(() => void res.reload())
  const threads = res.data?.items ?? []
  if (res.loading) return <Loading />
  if (res.error) return <ErrorState message={res.error.message} retry={res.reload} />
  return (
    <div className="mx-auto max-w-2xl">
      <PageTitle title="Chats" subtitle="Ask questions and agree a price here. Phone numbers and links are hidden to keep everyone safe." />
      {threads.length === 0 ? (
        <EmptyState icon={<MessageCircle className="h-10 w-10" />} title="No chats yet" text="Tap “Ask the seller” or “Make an offer” on any item." action={<Link to="/browse"><Button>Browse items</Button></Link>} />
      ) : (
        <ul className="divide-y divide-stone-200 overflow-hidden rounded-2xl border border-stone-200 bg-white">
          {threads.map((t) => {
            const l = t.listing
            const other = t.buyerId === me?.id ? t.seller : t.buyer
            const last = t.lastMessage
            return (
              <li key={t.id}>
                <Link to={`/chats/${t.id}`} className="flex items-center gap-3 p-3 hover:bg-stone-50">
                  {l && <ItemImage listing={l} className="h-12 w-12 shrink-0 rounded-xl" />}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">
                      {other?.name} · <span className="font-normal text-stone-600">{l?.title}</span>
                    </p>
                    <p className="truncate text-sm text-stone-500">
                      {last ? (last.kind === 'offer' ? `Offer: ${rupees(last.offer!.amount)}` : last.text) : 'Say hello'}
                    </p>
                  </div>
                  {last && <span className="shrink-0 text-xs text-stone-400">{timeAgo(last.createdAt)}</span>}
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

const QUICK = ['Is it still available?', 'Any scratches or dents?', 'Is the bill available?', 'Why are you selling it?']

export function ChatThread() {
  const { id = '' } = useParams()
  const nav = useNavigate()
  const { me, socket } = useStore()
  const res = useResource(() => api.thread(id), [id])
  const t = res.data
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [warn, setWarn] = useState(false)
  const [counterFor, setCounterFor] = useState<string | null>(null)
  const [counter, setCounter] = useState('')
  const [offerOpen, setOfferOpen] = useState(false)
  const [offer, setOffer] = useState('')
  const list = useRef<HTMLDivElement>(null)

  // Live: join this chat's room (again after every reconnect) and merge incoming messages.
  useEffect(() => {
    if (!socket) return
    const join = () => socket.emit('thread:join', id)
    join()
    socket.on('connect', join)
    return () => {
      socket.off('connect', join)
      socket.emit('thread:leave', id)
    }
  }, [socket, id])
  const merge = (incoming: ApiMessage[]) =>
    res.setData((prev) => {
      if (!prev) return prev
      const messages = [...(prev.messages ?? [])]
      for (const m of incoming) {
        const i = messages.findIndex((x) => x.id === m.id)
        if (i >= 0) messages[i] = m
        else messages.push(m)
      }
      return { ...prev, messages }
    })
  useSocketEvent<ApiMessage>('message', (m) => {
    if (m.threadId !== id) return
    merge([m])
    // Offers and system lines can change other messages (an older offer becomes "countered") or the
    // agreed price, so fetch the thread again for those.
    if (m.kind !== 'text') void res.reload()
  })
  useOnReconnect(() => void res.reload())

  const messages = (t?.messages ?? []).map(withAt)
  // Scroll only the message list, not the whole page, so the thread header stays visible.
  useEffect(() => {
    const el = list.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages.length])

  if (res.loading) return <Loading />
  if (res.error && res.error.status !== 404) return <ErrorState message={res.error.message} retry={res.reload} />
  if (!t) return <EmptyState icon={<MessageCircle className="h-10 w-10" />} title="Chat not found" action={<Link to="/chats"><Button>All chats</Button></Link>} />
  const l = t.listing
  const isBuyer = t.buyerId === me?.id
  const other = isBuyer ? t.seller : t.buyer

  /** Runs an action; on success refetches nothing (the socket or the response updates the list). */
  const act = async (fn: () => Promise<void>) => {
    setSending(true)
    setError('')
    try {
      await fn()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setSending(false)
    }
  }
  const send = (body: string) =>
    act(async () => {
      const r = await api.sendMessage(t.id, body)
      merge([r.message])
      setWarn(r.masked)
    })
  const offerAction = (fn: () => Promise<unknown>) =>
    act(async () => {
      await fn()
      await res.reload()
    })

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const body = text.trim()
    if (!body || sending) return
    setText('')
    void send(body)
  }

  return (
    <div className="mx-auto flex h-[calc(100dvh-14.5rem)] max-w-2xl flex-col md:h-[calc(100dvh-9rem)]">
      <div className="flex items-center gap-3 border-b border-stone-200 pb-3">
        <button onClick={() => nav('/chats')} aria-label="Back to chats">
          <ChevronLeft className="h-5 w-5" />
        </button>
        {l && <ItemImage listing={l} className="h-11 w-11 rounded-xl" />}
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{other?.name}</p>
          {l && (
            <Link to={`/item/${l.id}`} className="block truncate text-xs text-stone-600 hover:underline">
              {l.title} · {rupees(l.price)}
            </Link>
          )}
        </div>
        {isBuyer && l?.status === 'live' && (
          <Button size="sm" onClick={() => nav(`/checkout/${l.id}`)}>
            Buy {t.agreedPrice ? rupees(t.agreedPrice) : ''}
          </Button>
        )}
      </div>

      <div ref={list} className="flex-1 space-y-3 overflow-y-auto py-4">
        <p className="mx-auto flex max-w-sm items-start gap-2 rounded-xl bg-stone-100 p-2.5 text-xs text-stone-600">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" /> Keep all talk and payment in the app. Phone numbers, emails and links are hidden automatically.
        </p>
        {messages.map((m) => {
          if (m.kind === 'system')
            return (
              <p key={m.id} className="mx-auto max-w-sm rounded-xl bg-brand-50 p-2.5 text-center text-xs text-brand-900">
                {m.text}
              </p>
            )
          const mineMsg = m.from === me?.id
          if (m.kind === 'offer' && m.offer) {
            const canRespond = !mineMsg && m.offer.status === 'pending'
            return (
              <div key={m.id} className={clsx('flex', mineMsg ? 'justify-end' : 'justify-start')}>
                <div className={clsx('w-64 rounded-2xl border p-3', mineMsg ? 'border-brand-200 bg-brand-50' : 'border-stone-200 bg-white')}>
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-stone-500">
                    <Tag className="h-3.5 w-3.5" /> {mineMsg ? 'Your offer' : 'Offer'}
                  </p>
                  <p className="text-xl font-extrabold">{rupees(m.offer.amount)}</p>
                  <p className="text-xs capitalize text-stone-500">{m.offer.status}</p>
                  {canRespond && (
                    <div className="mt-2 grid grid-cols-3 gap-1.5">
                      <Button size="sm" disabled={sending || l?.status !== 'live'} onClick={() => void offerAction(() => api.respondOffer(m.id, 'accept'))}>
                        Accept
                      </Button>
                      <Button size="sm" variant="secondary" disabled={sending || l?.status !== 'live'} onClick={() => setCounterFor(m.id)}>
                        Counter
                      </Button>
                      <Button size="sm" variant="ghost" disabled={sending} onClick={() => void offerAction(() => api.respondOffer(m.id, 'decline'))}>
                        Decline
                      </Button>
                    </div>
                  )}
                </div>
              </div>
            )
          }
          return (
            <div key={m.id} className={clsx('flex', mineMsg ? 'justify-end' : 'justify-start')}>
              <div className={clsx('max-w-[78%] rounded-2xl px-3 py-2 text-sm', mineMsg ? 'rounded-br-md bg-brand-700 text-white' : 'rounded-bl-md bg-white ring-1 ring-stone-200')}>
                {m.text}
                <span className={clsx('mt-0.5 block text-[10px]', mineMsg ? 'text-brand-100' : 'text-stone-400')}>{timeAgo(m.at)}</span>
              </div>
            </div>
          )
        })}
      </div>

      {error && (
        <div className="mb-2">
          <FormError error={error} />
        </div>
      )}
      {warn && (
        <p className="mb-2 flex items-center gap-1.5 rounded-lg bg-accent-100 p-2 text-xs text-accent-700">
          <ShieldAlert className="h-4 w-4" /> Contact details were hidden. Deals outside the app aren’t covered by the guarantee.
        </p>
      )}
      {messages.length === 0 && (
        <div className="scrollbar-none mb-2 flex gap-2 overflow-x-auto">
          {QUICK.map((q) => (
            <button key={q} disabled={sending} onClick={() => void send(q)} className="shrink-0 rounded-full border border-stone-300 bg-white px-3 py-1.5 text-xs">
              {q}
            </button>
          ))}
        </div>
      )}
      <form onSubmit={submit} className="flex gap-2 border-t border-stone-200 pt-3">
        {isBuyer && l?.status === 'live' && (
          <Button type="button" variant="secondary" onClick={() => setOfferOpen(true)} aria-label="Make an offer">
            <Tag className="h-4 w-4" />
          </Button>
        )}
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Type a message" maxLength={1000} className={inputCls} aria-label="Message" />
        <Button type="submit" aria-label="Send" disabled={sending || !text.trim()}>
          <Send className="h-4 w-4" />
        </Button>
      </form>

      <Sheet open={!!counterFor} onClose={() => setCounterFor(null)} title="Counter-offer">
        <input inputMode="numeric" className={inputCls} placeholder="Your price in ₹" value={counter} onChange={(e) => setCounter(e.target.value.replace(/\D/g, ''))} aria-label="Counter amount" />
        <Button
          className="mt-4 w-full"
          disabled={!counter || (!!l && Number(counter) > l.price) || sending}
          onClick={() => {
            const offerId = counterFor!
            setCounterFor(null)
            setCounter('')
            void offerAction(() => api.respondOffer(offerId, Number(counter)))
          }}
        >
          Send counter-offer
        </Button>
      </Sheet>
      <Sheet open={offerOpen} onClose={() => setOfferOpen(false)} title="Make an offer">
        <input inputMode="numeric" className={inputCls} placeholder="Your offer in ₹" value={offer} onChange={(e) => setOffer(e.target.value.replace(/\D/g, ''))} aria-label="Offer amount" />
        <Button
          className="mt-4 w-full"
          disabled={!offer || (!!l && Number(offer) > l.price) || sending}
          onClick={() => {
            setOfferOpen(false)
            setOffer('')
            void offerAction(() => api.makeOffer(t.id, Number(offer)))
          }}
        >
          Send offer
        </Button>
      </Sheet>
    </div>
  )
}
