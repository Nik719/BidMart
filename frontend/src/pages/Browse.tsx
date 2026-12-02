import clsx from 'clsx'
import { SearchX, SlidersHorizontal } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router-dom'
import { ListingCard } from '../components/ListingCard'
import { Button, EmptyState, ErrorState, inputCls, Loading, PageTitle, Sheet } from '../components/ui'
import { api } from '../lib/api'
import type { ApiListing } from '../lib/api'
import { CATEGORIES, CONDITIONS } from '../lib/categories'
import { useStore } from '../store/AppStore'
import type { Category, Condition } from '../types'

type Sort = 'relevance' | 'newest' | 'price_asc' | 'price_desc'

export default function Browse() {
  const { t } = useTranslation()
  const { cityId, city } = useStore()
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

  // Price boxes wait until typing stops before searching again.
  const [prices, setPrices] = useState({ min: '', max: '' })
  useEffect(() => {
    const id = setTimeout(() => setPrices({ min, max }), 400)
    return () => clearTimeout(id)
  }, [min, max])
  useEffect(() => setArea(''), [cityId])

  const [results, setResults] = useState<ApiListing[]>([])
  const [total, setTotal] = useState(0)
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)

  // Server-side search, filters and ranking (boosted items first in "Recommended"). Page 1 replaces
  // the results; "Show more" appends the next page.
  const filterKey = JSON.stringify([cityId, q, cat, area, cond, prices, freeProtection, sort, retry])
  const [paging, setPaging] = useState({ key: filterKey, page: 1 })
  const page = paging.key === filterKey ? paging.page : 1
  useEffect(() => {
    if (!cityId) return
    let cancelled = false
    setLoading(true)
    setError('')
    api
      .browse({
        city: cityId, q: q || undefined, category: cat, area, condition: cond, sort, page, limit: 24,
        minPrice: prices.min ? Number(prices.min) : undefined, maxPrice: prices.max ? Number(prices.max) : undefined,
        freeProtection: freeProtection || undefined,
      })
      .then((r) => {
        if (cancelled) return
        setResults((prev) => (page === 1 ? r.items : [...prev, ...r.items.filter((x) => !prev.some((p) => p.id === x.id))]))
        setTotal(r.total)
        setHasMore(r.hasMore)
      })
      .catch((e: Error) => !cancelled && setError(e.message))
      .finally(() => !cancelled && setLoading(false))
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterKey, page])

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
          <option value="">{t('city.all', { city: city?.name ?? '' })}</option>
          {(city?.areas ?? []).map((a) => (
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
      <PageTitle title={q ? `Results for “${q}”` : cat ? CATEGORIES.find((c) => c.id === cat)?.label ?? 'Browse' : 'Browse'} subtitle={city ? `${total} items ${t('city.in', { city: city.name })}` : undefined} />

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
          {error && results.length === 0 ? (
            <ErrorState message={error} retry={() => setRetry((n) => n + 1)} />
          ) : loading && page === 1 ? (
            <Loading />
          ) : results.length === 0 ? (
            <EmptyState icon={<SearchX className="h-10 w-10" />} title="Nothing matches yet" text="Try another word, remove a filter, or check back soon: new items are listed every day." />
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-3 xl:grid-cols-4">
              {results.map((l) => (
                <ListingCard key={l.id} listing={l} />
              ))}
            </div>
          )}
          {hasMore && results.length > 0 && (
            <div className="mt-4 flex justify-center">
              <Button variant="secondary" disabled={loading} onClick={() => setPaging({ key: filterKey, page: page + 1 })}>
                {loading ? t('state.loading') : 'Show more'}
              </Button>
            </div>
          )}
          {error && results.length > 0 && <p className="mt-3 text-center text-sm text-red-600">{error}</p>}
          {results.length > 0 && <p className="mt-4 text-center text-xs text-stone-500">Sellers verified: {results.filter((l) => l.seller?.kycVerified).length} of {results.length} shown</p>}
        </div>
      </div>

      <Sheet open={open} onClose={() => setOpen(false)} title="Filters">
        {filters}
        <Button className="mt-5 w-full" onClick={() => setOpen(false)}>
          Show {total} items
        </Button>
      </Sheet>
    </div>
  )
}
