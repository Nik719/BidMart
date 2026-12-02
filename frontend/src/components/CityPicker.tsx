import clsx from 'clsx'
import { Check, MapPin, Search } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation } from 'react-router-dom'
import { useStore } from '../store/AppStore'
import { inputCls, Sheet } from './ui'

/** Header button showing the current city; opens the picker. */
export function CityButton({ className }: { className?: string }) {
  const { t } = useTranslation()
  const { city, setCityPickerOpen } = useStore()
  return (
    <button
      onClick={() => setCityPickerOpen(true)}
      className={clsx('flex max-w-36 items-center gap-1 rounded-full px-2 py-1 text-sm font-medium text-stone-700 hover:bg-stone-100', className)}
      aria-label={t('city.change')}
    >
      <MapPin className="h-4 w-4 shrink-0 text-brand-700" />
      <span className="truncate">{city?.name ?? t('city.pick')}</span>
    </button>
  )
}

/** City picker sheet. It opens by itself on the first visit, until a city is chosen. */
export function CityPicker() {
  const { t } = useTranslation()
  const { cities, citiesFailed, cityId, setCity, cityPickerOpen, setCityPickerOpen } = useStore()
  const [q, setQ] = useState('')
  const { pathname } = useLocation()
  // Not on the login page: a returning user's city comes from their profile after they sign in.
  const mustPick = !cityId && cities.length > 0 && pathname !== '/login'
  const open = cityPickerOpen || mustPick
  const needle = q.trim().toLowerCase()
  const list = cities.filter((c) => !needle || c.name.toLowerCase().includes(needle) || c.state.toLowerCase().includes(needle))

  const close = () => {
    if (!mustPick) setCityPickerOpen(false)
  }

  return (
    <Sheet open={open} onClose={close} title={t('city.pick')}>
      <p className="mb-3 text-sm text-stone-600">{t('city.pickText')}</p>
      <div className="relative mb-3">
        <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-stone-400" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('city.search')} aria-label={t('city.search')} className={`${inputCls} pl-9`} />
      </div>
      {citiesFailed && <p className="text-sm text-red-600">{t('city.failed')}</p>}
      {list.length === 0 && !citiesFailed && <p className="py-4 text-center text-sm text-stone-500">{t('city.none')}</p>}
      <ul className="grid grid-cols-2 gap-2">
        {list.map((c) => (
          <li key={c.id}>
            <button
              onClick={() => {
                setCity(c.id)
                setCityPickerOpen(false)
                setQ('')
              }}
              className={clsx('flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left', c.id === cityId ? 'border-brand-600 bg-brand-50' : 'border-stone-200 hover:border-brand-500')}
            >
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold">{c.name}</span>
                <span className="block truncate text-xs text-stone-500">{c.state}</span>
              </span>
              {c.id === cityId && <Check className="h-4 w-4 shrink-0 text-brand-700" />}
            </button>
          </li>
        ))}
      </ul>
    </Sheet>
  )
}
