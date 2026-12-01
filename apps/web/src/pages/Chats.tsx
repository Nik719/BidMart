import clsx from 'clsx'
import { ChevronLeft, Info, MessageCircle, Send, ShieldAlert, Tag } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ItemImage } from '../components/ItemImage'
import { Button, EmptyState, inputCls, PageTitle, Sheet } from '../components/ui'
import { rupees, timeAgo } from '../lib/format'
import { useStore } from '../store/AppStore'

export function ChatList() {
  const { state, me, listing, user } = useStore()
  const threads = state.threads
    .filter((t) => t.buyerId === me.id || t.sellerId === me.id)
    .sort((a, b) => +new Date(b.messages.at(-1)?.at ?? 0) - +new Date(a.messages.at(-1)?.at ?? 0))
  return (
    <div className="mx-auto max-w-2xl">
      <PageTitle title="Chats" subtitle="Ask questions and agree a price here. Phone numbers and links are hidden to keep everyone safe." />
      {threads.length === 0 ? (
        <EmptyState icon={<MessageCircle className="h-10 w-10" />} title="No chats yet" text="Tap “Ask the seller” or “Make an offer” on any item." action={<Link to="/browse"><Button>Browse items</Button></Link>} />
      ) : (
        <ul className="divide-y divide-stone-200 overflow-hidden rounded-2xl border border-stone-200 bg-white">
          {threads.map((t) => {
            const l = listing(t.listingId)
            const other = user(t.buyerId === me.id ? t.sellerId : t.buyerId)
            const last = t.messages.at(-1)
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
                  {last && <span className="shrink-0 text-xs text-stone-400">{timeAgo(last.at)}</span>}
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
  const { state, me, listing, user, sendMessage, makeOffer, respondOffer } = useStore()
  const t = state.threads.find((x) => x.id === id)
  const [text, setText] = useState('')
  const [warn, setWarn] = useState(false)
  const [counterFor, setCounterFor] = useState<string | null>(null)
  const [counter, setCounter] = useState('')
  const [offerOpen, setOfferOpen] = useState(false)
  const [offer, setOffer] = useState('')
  const list = useRef<HTMLDivElement>(null)

  // Scroll only the message list, not the whole page, so the thread header stays visible.
  useEffect(() => {
    const el = list.current
    if (el) el.scrollTop = el.scrollHeight
  }, [t?.messages.length])

  if (!t) return <EmptyState icon={<MessageCircle className="h-10 w-10" />} title="Chat not found" action={<Link to="/chats"><Button>All chats</Button></Link>} />
  const l = listing(t.listingId)
  const isBuyer = t.buyerId === me.id
  const other = user(isBuyer ? t.sellerId : t.buyerId)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!text.trim()) return
    const res = sendMessage(t.id, text.trim())
    setWarn(res.masked)
    setText('')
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
        {t.messages.map((m) => {
          if (m.kind === 'system')
            return (
              <p key={m.id} className="mx-auto max-w-sm rounded-xl bg-brand-50 p-2.5 text-center text-xs text-brand-900">
                {m.text}
              </p>
            )
          const mineMsg = m.from === me.id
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
                      <Button size="sm" onClick={() => respondOffer(t.id, m.id, 'accepted')}>
                        Accept
                      </Button>
                      <Button size="sm" variant="secondary" onClick={() => setCounterFor(m.id)}>
                        Counter
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => respondOffer(t.id, m.id, 'declined')}>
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

      {warn && (
        <p className="mb-2 flex items-center gap-1.5 rounded-lg bg-accent-100 p-2 text-xs text-accent-700">
          <ShieldAlert className="h-4 w-4" /> Contact details were hidden. Deals outside the app aren’t covered by the guarantee.
        </p>
      )}
      {t.messages.length === 0 && (
        <div className="scrollbar-none mb-2 flex gap-2 overflow-x-auto">
          {QUICK.map((q) => (
            <button key={q} onClick={() => sendMessage(t.id, q)} className="shrink-0 rounded-full border border-stone-300 bg-white px-3 py-1.5 text-xs">
              {q}
            </button>
          ))}
        </div>
      )}
      <form onSubmit={submit} className="flex gap-2 border-t border-stone-200 pt-3">
        {isBuyer && (
          <Button type="button" variant="secondary" onClick={() => setOfferOpen(true)} aria-label="Make an offer">
            <Tag className="h-4 w-4" />
          </Button>
        )}
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Type a message" className={inputCls} aria-label="Message" />
        <Button type="submit" aria-label="Send">
          <Send className="h-4 w-4" />
        </Button>
      </form>

      <Sheet open={!!counterFor} onClose={() => setCounterFor(null)} title="Counter-offer">
        <input inputMode="numeric" className={inputCls} placeholder="Your price in ₹" value={counter} onChange={(e) => setCounter(e.target.value.replace(/\D/g, ''))} aria-label="Counter amount" />
        <Button
          className="mt-4 w-full"
          disabled={!counter}
          onClick={() => {
            respondOffer(t.id, counterFor!, Number(counter))
            setCounterFor(null)
            setCounter('')
          }}
        >
          Send counter-offer
        </Button>
      </Sheet>
      <Sheet open={offerOpen} onClose={() => setOfferOpen(false)} title="Make an offer">
        <input inputMode="numeric" className={inputCls} placeholder="Your offer in ₹" value={offer} onChange={(e) => setOffer(e.target.value.replace(/\D/g, ''))} aria-label="Offer amount" />
        <Button
          className="mt-4 w-full"
          disabled={!offer}
          onClick={() => {
            makeOffer(t.id, Number(offer))
            setOfferOpen(false)
            setOffer('')
          }}
        >
          Send offer
        </Button>
      </Sheet>
    </div>
  )
}
