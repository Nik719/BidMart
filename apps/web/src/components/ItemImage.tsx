import clsx from 'clsx'
import { useState } from 'react'
import { categoryMeta } from '../lib/categories'
import type { Listing } from '../types'

/** Shows the first uploaded photo, or a category placeholder for demo listings without photos. */
export function ItemImage({ listing, className, index = 0 }: { listing: Pick<Listing, 'photos' | 'category' | 'title'>; className?: string; index?: number }) {
  const meta = categoryMeta(listing.category)
  const src = listing.photos[index]
  const [broken, setBroken] = useState<string>()
  // A photo that fails to load (deleted, offline) falls back to the category placeholder.
  if (src && broken !== src) return <img src={src} alt={listing.title} loading="lazy" onError={() => setBroken(src)} className={clsx('object-cover', className)} />
  const Icon = meta.icon
  return (
    <div className={clsx('flex items-center justify-center bg-gradient-to-br', meta.tint, className)} role="img" aria-label={`${meta.label} placeholder photo`}>
      <Icon className="h-1/3 w-1/3 opacity-70" strokeWidth={1.5} />
    </div>
  )
}
