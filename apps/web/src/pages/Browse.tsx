import clsx from 'clsx'
import { SearchX, SlidersHorizontal } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { isBoosted, ListingCard } from '../components/ListingCard'
import { Button, EmptyState, inputCls, PageTitle, Sheet } from '../components/ui'
import { AREAS } from '../data/mock'
import { CATEGORIES, CONDITIONS } from '../lib/categories'
import { useStore } from '../store/AppStore'
import type { Category, Condition } from '../types'

type Sort = 'relevance' | 'newest' | 'price_asc' | 'price_desc'

export default function Browse() {
  const { state, user } = useStore()
  const [params, setParams] = useSearchParams()
  const q = params.get('q') ?? ''
  const cat = (params.get('cat') ?? '') as Category | ''
  const [area, setArea] = useState('')
  const [cond, setCond] = useState<Condition | ''>('')
  const [min, setMin] = useState('')
  const [max, setMax] = useState('')
  const [freeProtection, setFreeProtection] = useState(false)
  const [sort, setSort] = useState<Sort>('relevance')
  const [open, setOpen] = useState(false)

  const results = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean)
    const list = state.listings.filter((l) => {
      if (l.status !== 'live') return false
      if (cat && l.category !== cat) return false
      if (area && l.area !== area) return false
      if (cond && l.condition !== cond) return false
      if (min && l.price < Number(min)) return false
      if (max && l.price > Number(max)) return false
      if (freeProtection && !l.sellerCoversFee) return false
      const hay = `${l.title} ${l.description} ${Object.values(l.details).join(' ')}`.toLowerCase()
      return words.every((w) => hay.includes(w))
    })
    // Boosted items lift within results, at most 3 per page (PRD v2 ranking rule).
    const byDate = (a: (typeof list)[0], b: (typeof list)[0]) => +new Date(b.createdAt) - +new Date(a.createdAt)
    if (sort === 'price_asc') return [...list].sort((a, b) => a.price - b.price)
    if (sort === 'price_desc') return [...list].sort((a, b) => b.price - a.price)
    if (sort === 'newest') return [...list].sort(byDate)
    const boosted = list.filter(isBoosted).sort(byDate).slice(0, 3)
    return [...boosted, ...list.filter((l) => !boosted.includes(l)).sort(byDate)]
  }, [state.listings, q, cat, area, cond, min, max, freeProtection, sort])

  const setCat = (c: Category | '') => {
    const next = new URLSearchParams(params)
    if (c) next.set('cat', c)
    else next.delete('cat')
    setParams(next)
  }
  const activeFilters = [area, cond, min, max, freeProtection ? 'x' : ''].filter(Boolean).length

  const filters = (
    <div className="space-y-4">
      <div>
        <p className="mb-1.5 text-sm font-medium">Area</p>
        <select value={area} onChange={(e) => setArea(e.target.value)} className={inputCls}>
          <option value="">All of Bengaluru</option>
          {AREAS.map((a) => (
            <option key={a}>{a}</option>
          ))}
        </select>
      </div>
      <div>
        <p className="mb-1.5 text-sm font-medium">Condition</p>
        <div className="flex flex-wrap gap-2">
          {(['', ...Object.keys(CONDITIONS)] as (Condition | '')[]).map((c) => (
            <button
              key={c || 'any'}
              onClick={() => setCond(c)}
              className={clsx('rounded-full border px-3 py-1 text-sm', cond === c ? 'border-brand-600 bg-brand-50 text-brand-700' : 'border-stone-300')}
            >
              {c ? CONDITIONS[c] : 'Any'}
            </button>
          ))}
        </div>
      </div>
      <div>
        <p className="mb-1.5 text-sm font-medium">Price (₹)</p>
        <div className="flex gap-2">
          <input inputMode="numeric" placeholder="Min" value={min} onChange={(e) => setMin(e.target.value.replace(/\D/g, ''))} className={inputCls} aria-label="Minimum price" />
          <input inputMode="numeric" placeholder="Max" value={max} onChange={(e) => setMax(e.target.value.replace(/\D/g, ''))} className={inputCls} aria-label="Maximum price" />
        </div>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={freeProtection} onChange={(e) => setFreeProtection(e.target.checked)} className="h-4 w-4 accent-brand-700" />
        Only “Free protection” (seller pays the fee)
      </label>
      <Button
        variant="ghost"
        size="sm"
        onClick={() => {
          setArea('')
          setCond('')
          setMin('')
          setMax('')
          setFreeProtection(false)
        }}
      >
        Clear filters
      </Button>
    </div>
  )

  return (
    <div>
      <PageTitle title={q ? `Results for “${q}”` : cat ? CATEGORIES.find((c) => c.id === cat)?.label ?? 'Browse' : 'Browse'} subtitle={`${results.length} items in Bengaluru`} />

      <div className="scrollbar-none -mx-4 mb-4 flex gap-2 overflow-x-auto px-4">
        <button onClick={() => setCat('')} className={clsx('shrink-0 rounded-full border px-3 py-1.5 text-sm', !cat ? 'border-brand-700 bg-brand-700 text-white' : 'border-stone-300 bg-white')}>
          All
        </button>
        {CATEGORIES.map((c) => (
          <button
            key={c.id}
            onClick={() => setCat(c.id)}
            className={clsx('shrink-0 rounded-full border px-3 py-1.5 text-sm', cat === c.id ? 'border-brand-700 bg-brand-700 text-white' : 'border-stone-300 bg-white')}
          >
            {c.label}
          </button>
        ))}
      </div>

      <div className="flex gap-6">
        <aside className="hidden w-60 shrink-0 md:block">
          <div className="sticky top-20 rounded-2xl border border-stone-200 bg-white p-4">{filters}</div>
        </aside>
        <div className="flex-1">
          <div className="mb-3 flex items-center justify-between gap-2">
            <Button variant="secondary" size="sm" className="md:hidden" onClick={() => setOpen(true)}>
              <SlidersHorizontal className="h-4 w-4" /> Filters{activeFilters ? ` (${activeFilters})` : ''}
            </Button>
            <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} className="ml-auto rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-sm" aria-label="Sort">
              <option value="relevance">Recommended</option>
              <option value="newest">Newest first</option>
              <option value="price_asc">Price: low to high</option>
              <option value="price_desc">Price: high to low</option>
            </select>
          </div>
          {results.length === 0 ? (
            <EmptyState icon={<SearchX className="h-10 w-10" />} title="Nothing matches yet" text="Try another word, remove a filter, or check back soon: new items are listed every day." />
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-3 xl:grid-cols-4">
              {results.map((l) => (
                <ListingCard key={l.id} listing={l} />
              ))}
            </div>
          )}
          {results.length > 0 && <p className="mt-4 text-center text-xs text-stone-500">Sellers verified: {results.filter((l) => user(l.sellerId)?.kycVerified).length} of {results.length}</p>}
        </div>
      </div>

      <Sheet open={open} onClose={() => setOpen(false)} title="Filters">
        {filters}
        <Button className="mt-5 w-full" onClick={() => setOpen(false)}>
          Show {results.length} items
        </Button>
      </Sheet>
    </div>
  )
}
