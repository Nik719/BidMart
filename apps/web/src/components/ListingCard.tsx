import { BadgeCheck, MapPin, ShieldCheck, Zap } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { CONDITIONS } from '../lib/categories'
import { rupees, timeAgo } from '../lib/format'
import { useStore } from '../store/AppStore'
import type { Listing } from '../types'
import { ItemImage } from './ItemImage'

export function isBoosted(l: Listing) {
  return !!l.boostedUntil && new Date(l.boostedUntil) > new Date()
}

export function ListingCard({ listing }: { listing: Listing }) {
  const { t } = useTranslation()
  const { user } = useStore()
  const seller = user(listing.sellerId)
  return (
    <Link to={`/item/${listing.id}`} className="group block overflow-hidden rounded-2xl border border-stone-200 bg-white transition hover:shadow-md">
      <div className="relative">
        <ItemImage listing={listing} className="aspect-square w-full transition group-hover:scale-[1.02]" />
        <div className="absolute top-2 left-2 flex flex-wrap gap-1">
          {isBoosted(listing) && (
            <span className="inline-flex items-center gap-0.5 rounded-full bg-accent-500 px-2 py-0.5 text-[11px] font-semibold text-stone-900">
              <Zap className="h-3 w-3" /> {t('common.boosted')}
            </span>
          )}
          {listing.sellerCoversFee && (
            <span className="inline-flex items-center gap-0.5 rounded-full bg-brand-700 px-2 py-0.5 text-[11px] font-semibold text-white">
              <ShieldCheck className="h-3 w-3" /> {t('common.freeProtection')}
            </span>
          )}
        </div>
        {listing.status !== 'live' && (
          <span className="absolute inset-0 flex items-center justify-center bg-white/60 text-sm font-bold text-stone-800">
            {listing.status === 'sold' ? t('common.sold') : listing.status === 'reserved' ? t('common.reserved') : 'In review'}
          </span>
        )}
      </div>
      <div className="p-3">
        <p className="text-base font-bold">{rupees(listing.price)}</p>
        <p className="mt-0.5 line-clamp-2 min-h-10 text-sm text-stone-800">{listing.title}</p>
        <div className="mt-2 flex items-center justify-between text-xs text-stone-500">
          <span className="flex items-center gap-1 truncate">
            <MapPin className="h-3 w-3 shrink-0" /> {listing.area}
          </span>
          <span className="shrink-0">{timeAgo(listing.createdAt)}</span>
        </div>
        <div className="mt-2 flex items-center gap-2 text-xs">
          <span className="rounded bg-stone-100 px-1.5 py-0.5 text-stone-700">{CONDITIONS[listing.condition]}</span>
          {seller?.kycVerified && (
            <span className="flex items-center gap-0.5 text-brand-700">
              <BadgeCheck className="h-3.5 w-3.5" /> {t('common.verifiedSeller')}
            </span>
          )}
        </div>
      </div>
    </Link>
  )
}
