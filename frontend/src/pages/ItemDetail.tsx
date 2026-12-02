import clsx from 'clsx'
import { BadgeCheck, ChevronLeft, ClipboardCheck, Eye, Flag, MapPin, MessageCircle, Receipt, Share2, ShieldCheck, Star, Zap } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ItemImage } from '../components/ItemImage'
import { isBoosted, ListingCard } from '../components/ListingCard'
import { PaymentLogos, TrustStrip } from '../components/Trust'
import { Badge, Button, Card, EmptyState, ErrorState, FormError, inputCls, Loading, Row, Sheet } from '../components/ui'
import { api } from '../lib/api'
import { categoryMeta, CONDITIONS } from '../lib/categories'
import { rupees, timeAgo } from '../lib/format'
import { RULES, protectionFee } from '../lib/rules'
import { useStore } from '../store/AppStore'
import { useResource } from '../lib/useResource'

export default function ItemDetail() {
  const { id = '' } = useParams()
  const { t } = useTranslation()
  const nav = useNavigate()
  const { loggedIn, me, cities } = useStore()
  // Refetch when the user signs in: the item page then includes their chat and agreed price.
  const item = useResource(() => api.listing(id), [id, me?.id])
  const l = item.data
  const similarRes = useResource(l ? () => api.browse({ city: l.city!, category: l.category, exclude: l.id, limit: 4 }) : null, [l?.id])
  const reviewsRes = useResource(l ? () => api.reviews(l.sellerId) : null, [l?.sellerId])
  const [photo, setPhoto] = useState(0)
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState('')
  const [offerOpen, setOfferOpen] = useState(false)
  const [offer, setOffer] = useState('')
  const [reported, setReported] = useState(false)
  const [shared, setShared] = useState(false)

  if (item.loading) return <Loading />
  if (item.error && item.error.status !== 404) return <ErrorState message={item.error.message} retry={item.reload} />
  if (!l) return <EmptyState icon={<Eye className="h-10 w-10" />} title="This item isn’t available" action={<Link to="/browse"><Button>Browse items</Button></Link>} />

  const seller = l.seller
  const sellerReviews = reviewsRes.data?.items ?? []
  const mine = l.sellerId === me?.id
  const agreed = l.agreedPrice
  const cityName = cities.find((c) => c.id === l.city)?.name ?? ''
  const price = agreed ?? l.price
  const fee = l.sellerCoversFee ? 0 : protectionFee(price)
  const meta = categoryMeta(l.category)
  const checks = l.qcChecklist
  const similar = similarRes.data?.items ?? []
  const photoCount = Math.max(1, l.photos.length)
  const available = l.status === 'live'
  const requireLogin = (fn: () => void) => () => (loggedIn ? fn() : nav(`/login?next=/item/${l.id}`))

  /** Opens (or reuses) the chat with the seller, optionally sending an offer first. */
  const openChat = async (offerAmount?: number) => {
    setBusy(true)
    setActionError('')
    try {
      const thread = l.myThreadId ? { id: l.myThreadId } : await api.startThread(l.id)
      if (offerAmount) await api.makeOffer(thread.id, offerAmount)
      setOfferOpen(false)
      nav(`/chats/${thread.id}`)
    } catch (e) {
      setActionError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const sendOffer = () => {
    const amount = Number(offer)
    if (amount) void openChat(amount)
  }
  const share = async () => {
    const url = window.location.href
    try {
      if (navigator.share) await navigator.share({ title: l.title, url })
      else await navigator.clipboard.writeText(url)
      setShared(true)
    } catch {
      /* user cancelled */
    }
  }

  return (
    <div>
      <button onClick={() => nav(-1)} className="mb-3 flex items-center gap-1 text-sm text-stone-600">
        <ChevronLeft className="h-4 w-4" /> Back
      </button>

      <div className="grid gap-6 lg:grid-cols-[1.1fr_1fr]">
        <div>
          <div className="relative overflow-hidden rounded-3xl border border-stone-200 bg-white">
            <ItemImage listing={l} index={photo} className="aspect-square w-full" />
            {isBoosted(l) && (
              <span className="absolute top-3 left-3 inline-flex items-center gap-1 rounded-full bg-accent-500 px-2.5 py-1 text-xs font-semibold">
                <Zap className="h-3.5 w-3.5" /> {t('common.boosted')}
              </span>
            )}
            <button onClick={share} className="absolute top-3 right-3 rounded-full bg-white/90 p-2 shadow" aria-label="Share">
              <Share2 className="h-4 w-4" />
            </button>
          </div>
          {photoCount > 1 && (
            <div className="mt-2 flex gap-2">
              {l.photos.map((_, i) => (
                <button key={i} onClick={() => setPhoto(i)} className={clsx('overflow-hidden rounded-xl border-2', photo === i ? 'border-brand-600' : 'border-transparent')}>
                  <ItemImage listing={l} index={i} className="h-16 w-16" />
                </button>
              ))}
            </div>
          )}
          {shared && <p className="mt-2 text-xs text-brand-700">Link ready to share.</p>}
        </div>

        <div className="space-y-4">
          <div>
            <div className="mb-2 flex flex-wrap gap-1.5">
              <Badge tone="brand">{meta.label}</Badge>
              <Badge>{CONDITIONS[l.condition]}</Badge>
              {l.billAvailable && (
                <Badge tone="sky">
                  <Receipt className="h-3 w-3" /> {t('common.billAvailable')}
                </Badge>
              )}
              {l.sellerCoversFee && (
                <Badge tone="accent">
                  <ShieldCheck className="h-3 w-3" /> {t('common.freeProtection')}
                </Badge>
              )}
            </div>
            <h1 className="text-xl font-bold sm:text-2xl">{l.title}</h1>
            <div className="mt-2 flex items-baseline gap-3">
              <p className="text-3xl font-extrabold">{rupees(price)}</p>
              {agreed && <span className="text-sm text-stone-500 line-through">{rupees(l.price)}</span>}
              {agreed && <Badge tone="brand">Your agreed price</Badge>}
            </div>
            <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-stone-600">
              <span className="flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5" /> {l.area}{cityName && `, ${cityName}`}
              </span>
              <span>Listed {timeAgo(l.createdAt)}</span>
              <span className="flex items-center gap-1">
                <Eye className="h-3.5 w-3.5" /> {l.views} views
              </span>
            </p>
          </div>

          {!mine && available && (
            <Card className="space-y-3">
              <Row label="Item price" value={rupees(price)} />
              <Row label={l.sellerCoversFee ? 'Buyer protection (paid by seller)' : `Buyer protection (${RULES.protectionRate * 100}%)`} value={l.sellerCoversFee ? 'Free' : rupees(fee)} />
              <Row label="Pickup, quality check & delivery" value={rupees(RULES.deliveryFee)} />
              <Row strong label="You pay" value={rupees(price + fee + RULES.deliveryFee)} />
              <div className="grid grid-cols-2 gap-2 pt-1">
                <Button size="lg" onClick={requireLogin(() => nav(`/checkout/${l.id}`))}>
                  {t('common.buyNow')}
                </Button>
                <Button size="lg" variant="secondary" onClick={requireLogin(() => setOfferOpen(true))}>
                  {t('common.makeOffer')}
                </Button>
              </div>
              <Button variant="ghost" className="w-full" disabled={busy} onClick={requireLogin(() => void openChat())}>
                <MessageCircle className="h-4 w-4" /> {t('common.chat')}
              </Button>
              {!offerOpen && <FormError error={actionError} />}
              <PaymentLogos />
            </Card>
          )}
          {mine && (
            <Card className="bg-stone-50">
              <p className="text-sm">This is your listing. Manage it from <Link to="/selling" className="font-semibold text-brand-700">My listings</Link>.</p>
            </Card>
          )}
          {!available && !mine && (
            <Card className="bg-stone-50">
              <p className="text-sm font-semibold">{l.status === 'sold' ? 'This item has been sold.' : l.status === 'reserved' ? 'Someone is buying this item right now.' : 'This item is being reviewed.'}</p>
              <p className="text-sm text-stone-600">Similar items are below.</p>
            </Card>
          )}

          <TrustStrip compact />

          {seller && (
            <Card>
              <div className="flex items-center gap-3">
                <span className="flex h-11 w-11 items-center justify-center rounded-full bg-brand-100 font-bold text-brand-700">{seller.name[0]}</span>
                <div className="flex-1">
                  <p className="flex items-center gap-1 font-semibold">
                    {seller.name} {seller.kycVerified && <BadgeCheck className="h-4 w-4 text-brand-600" aria-label="Verified seller" />}
                  </p>
                  <p className="text-xs text-stone-500">
                    {seller.area} · on BidMart since {new Date(seller.joinedAt).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })}
                  </p>
                </div>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2 text-center text-sm">
                <div className="rounded-xl bg-stone-50 py-2">
                  <p className="flex items-center justify-center gap-1 font-bold">
                    {seller.rating || '—'} <Star className="h-3.5 w-3.5 fill-accent-500 text-accent-500" />
                  </p>
                  <p className="text-xs text-stone-500">{seller.ratingCount} ratings</p>
                </div>
                <div className="rounded-xl bg-stone-50 py-2">
                  <p className="font-bold">{seller.salesCount}</p>
                  <p className="text-xs text-stone-500">items sold</p>
                </div>
                <div className="rounded-xl bg-stone-50 py-2">
                  <p className="font-bold">{seller.replyMins ? `${seller.replyMins} min` : '—'}</p>
                  <p className="text-xs text-stone-500">usual reply</p>
                </div>
              </div>
            </Card>
          )}
        </div>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.1fr_1fr]">
        <div className="space-y-6">
          <section>
            <h2 className="mb-2 font-bold">Details</h2>
            <dl className="grid grid-cols-2 overflow-hidden rounded-2xl border border-stone-200 bg-white text-sm">
              {Object.entries(l.details).map(([k, v]) => (
                <div key={k} className="border-b border-stone-100 p-3 odd:border-r">
                  <dt className="text-xs text-stone-500">{k}</dt>
                  <dd className="font-medium">{v}</dd>
                </div>
              ))}
            </dl>
          </section>
          <section>
            <h2 className="mb-2 font-bold">Description</h2>
            <p className="text-sm whitespace-pre-line text-stone-700">{l.description}</p>
          </section>
          <section>
            <h2 className="mb-2 flex items-center gap-2 font-bold">
              <ClipboardCheck className="h-5 w-5 text-brand-700" /> What we check at pickup
            </h2>
            <ul className="grid gap-1.5 text-sm sm:grid-cols-2">
              {checks.map((c) => (
                <li key={c} className="flex items-center gap-2 rounded-xl bg-white px-3 py-2 ring-1 ring-stone-200">
                  <span className="h-1.5 w-1.5 rounded-full bg-brand-500" /> {c}
                </li>
              ))}
            </ul>
            <p className="mt-2 text-xs text-stone-500">If the item fails any check, the order is cancelled and you get a full refund.</p>
          </section>
        </div>
        <section>
          <h2 className="mb-2 font-bold">Reviews of this seller</h2>
          {sellerReviews.length === 0 ? (
            <p className="text-sm text-stone-500">No reviews yet.</p>
          ) : (
            <ul className="space-y-3">
              {sellerReviews.map((r) => (
                <li key={r.id} className="rounded-2xl border border-stone-200 bg-white p-3 text-sm">
                  <div className="mb-1 flex items-center gap-2">
                    <span className="flex">
                      {Array.from({ length: 5 }, (_, i) => (
                        <Star key={i} className={clsx('h-3.5 w-3.5', i < r.stars ? 'fill-accent-500 text-accent-500' : 'text-stone-300')} />
                      ))}
                    </span>
                    <span className="text-xs text-stone-500">
                      {typeof r.buyerId === 'object' ? r.buyerId.name : 'Buyer'} · verified purchase · {timeAgo(r.createdAt)}
                    </span>
                  </div>
                  <p>{r.text}</p>
                  {r.sellerReply && <p className="mt-2 rounded-lg bg-stone-50 p-2 text-xs text-stone-600">Seller: {r.sellerReply}</p>}
                </li>
              ))}
            </ul>
          )}
          <button onClick={() => setReported(true)} className="mt-4 flex items-center gap-1 text-xs text-stone-500 hover:text-red-600" disabled={reported}>
            <Flag className="h-3.5 w-3.5" /> {reported ? 'Reported. Our team will review this listing.' : 'Report this listing'}
          </button>
        </section>
      </div>

      {similar.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-3 font-bold">Similar items</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {similar.map((s) => (
              <ListingCard key={s.id} listing={s} />
            ))}
          </div>
        </section>
      )}

      <Sheet open={offerOpen} onClose={() => setOfferOpen(false)} title="Make an offer">
        <p className="mb-3 text-sm text-stone-600">
          Listed at {rupees(l.price)}. The seller can accept, decline or counter. Offers well below the price are usually declined.
        </p>
        <div className="mb-3 flex gap-2">
          {[0.95, 0.9, 0.85].map((f) => {
            const v = Math.round((l.price * f) / 100) * 100
            return (
              <button key={f} onClick={() => setOffer(String(v))} className="flex-1 rounded-xl border border-stone-300 py-2 text-sm font-medium hover:border-brand-500">
                {rupees(v)}
              </button>
            )
          })}
        </div>
        <input inputMode="numeric" className={inputCls} placeholder="Your offer in ₹" value={offer} onChange={(e) => setOffer(e.target.value.replace(/\D/g, ''))} aria-label="Offer amount" />
        {Number(offer) > l.price && <p className="mt-2 text-xs text-red-600">An offer can’t be above the listed price.</p>}
        <div className="mt-2">
          <FormError error={actionError} />
        </div>
        <Button className="mt-4 w-full" size="lg" disabled={!offer || Number(offer) > l.price || busy} onClick={sendOffer}>
          {busy ? 'Sending…' : 'Send offer'}
        </Button>
      </Sheet>
    </div>
  )
}
