import clsx from 'clsx'
import { BadgeCheck, HandHeart } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Badge, Button, Card, ErrorState, Field, FormError, inputCls, Loading, PageTitle } from '../components/ui'
import { api } from '../lib/api'
import { useResource } from '../lib/useResource'
import { CATEGORIES, categoryMeta } from '../lib/categories'
import { timeAgo } from '../lib/format'
import { RULES } from '../lib/rules'
import { useStore } from '../store/AppStore'
import type { Category, Donation } from '../types'

const STEPS: Donation['status'][] = ['listed', 'assigned', 'collected', 'confirmed']
const LABEL: Record<Donation['status'], string> = { listed: 'Listed', assigned: 'NGO assigned', collected: 'Collected', confirmed: 'Confirmed by NGO' }

export default function Donate() {
  const { t } = useTranslation()
  const { cityId, city } = useStore()
  const [title, setTitle] = useState('')
  const [category, setCategory] = useState<Category>('books')
  const ngoRes = useResource(cityId ? () => api.ngos(cityId) : null, [cityId])
  const mineRes = useResource(() => api.myDonations(), [])
  const ngos = (ngoRes.data?.items ?? []).filter((n) => n.accepts.includes(category))
  const [ngoId, setNgoId] = useState('')
  const mine = mineRes.data?.items ?? []
  const ngo = ngos.find((n) => n.id === ngoId) ?? ngos[0]
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const submit = async () => {
    if (!ngo) return
    setBusy(true)
    setError('')
    try {
      const d = await api.donate({ title: title.trim(), category, ngoId: ngo.id })
      setTitle('')
      mineRes.setData((prev) => ({ items: [{ ...d, ngoId: { id: ngo.id, name: ngo.name, area: ngo.area } }, ...(prev?.items ?? [])] }))
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto max-w-2xl">
      <PageTitle title="Donate" subtitle={`Give things you don’t use to verified NGOs. Earn ${RULES.points.perDonation} points when the NGO confirms they received it.`} />
      <Card className="mb-6 space-y-4">
        <Field label="What are you donating?">
          <input className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. 10 school books, a working table fan" />
        </Field>
        <Field label="Category">
          <select className={inputCls} value={category} onChange={(e) => { setCategory(e.target.value as Category); setNgoId('') }}>
            {CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </Field>
        <div>
          <p className="mb-1.5 text-sm font-medium">Choose an NGO {city && <span className="font-normal text-stone-500">{t('city.in', { city: city.name })}</span>}</p>
          {ngoRes.loading ? (
            <Loading />
          ) : ngoRes.error ? (
            <p className="text-sm text-red-600">{ngoRes.error.message}</p>
          ) : ngos.length === 0 ? (
            <p className="text-sm text-stone-500">No partner NGO {city ? t('city.in', { city: city.name }) : ''} accepts this category yet.</p>
          ) : (
            <div className="space-y-2">
              {ngos.map((n) => (
                <label key={n.id} className={clsx('flex items-center gap-3 rounded-xl border p-3 text-sm', ngo?.id === n.id ? 'border-brand-600 bg-brand-50' : 'border-stone-200')}>
                  <input type="radio" checked={ngo?.id === n.id} onChange={() => setNgoId(n.id)} className="accent-brand-700" />
                  <span className="flex-1">
                    <span className="flex items-center gap-1 font-medium">
                      {n.name} {n.verified && <BadgeCheck className="h-4 w-4 text-brand-600" />}
                    </span>
                    <span className="text-xs text-stone-500">{n.area}</span>
                  </span>
                </label>
              ))}
            </div>
          )}
        </div>
        <FormError error={error} />
        <Button className="w-full" disabled={title.trim().length < 3 || !ngo || busy} onClick={() => void submit()}>
          <HandHeart className="h-4 w-4" /> Donate
        </Button>
      </Card>

      <h2 className="mb-2 font-bold">Your donations</h2>
      {mineRes.loading ? (
        <Loading />
      ) : mineRes.error ? (
        <ErrorState message={mineRes.error.message} retry={mineRes.reload} />
      ) : mine.length === 0 ? (
        <p className="text-sm text-stone-500">Nothing yet. Your first donation is one form away.</p>
      ) : (
        <ul className="space-y-3">
          {mine.map((d) => {
            const step = STEPS.indexOf(d.status)
            const Icon = categoryMeta(d.category).icon
            return (
              <li key={d.id}>
                <Card>
                  <div className="flex items-center gap-3">
                    <Icon className="h-5 w-5 text-stone-500" />
                    <div className="flex-1">
                      <p className="font-medium">{d.title}</p>
                      <p className="text-xs text-stone-500">
                        {typeof d.ngoId === 'object' ? d.ngoId.name : 'NGO'} · {timeAgo(d.createdAt)}
                      </p>
                    </div>
                    <Badge tone={d.status === 'confirmed' ? 'brand' : 'accent'}>{LABEL[d.status]}</Badge>
                  </div>
                  <div className="mt-3 flex gap-1">
                    {STEPS.map((s, i) => (
                      <span key={s} className={clsx('h-1.5 flex-1 rounded-full', i <= step ? 'bg-brand-600' : 'bg-stone-200')} />
                    ))}
                  </div>
                  {d.status !== 'confirmed' && <p className="mt-2 text-xs text-stone-500">Next: {LABEL[STEPS[step + 1]]}. Our team arranges pickup with the NGO.</p>}
                  {d.status === 'confirmed' && <p className="mt-2 text-xs text-brand-700">+{RULES.points.perDonation} points added. Thank you!</p>}
                </Card>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
