import clsx from 'clsx'
import { BadgeCheck, HandHeart } from 'lucide-react'
import { useState } from 'react'
import { Badge, Button, Card, Field, inputCls, PageTitle } from '../components/ui'
import { CATEGORIES, categoryMeta } from '../lib/categories'
import { timeAgo } from '../lib/format'
import { RULES } from '../lib/rules'
import { useStore } from '../store/AppStore'
import type { Category, Donation } from '../types'

const STEPS: Donation['status'][] = ['listed', 'assigned', 'collected', 'confirmed']
const LABEL: Record<Donation['status'], string> = { listed: 'Listed', assigned: 'NGO assigned', collected: 'Collected', confirmed: 'Confirmed by NGO' }

export default function Donate() {
  const { state, me, donate, advanceDonation } = useStore()
  const [title, setTitle] = useState('')
  const [category, setCategory] = useState<Category>('books')
  const ngos = state.ngos.filter((n) => n.accepts.includes(category))
  const [ngoId, setNgoId] = useState('')
  const mine = state.donations.filter((d) => d.donorId === me.id)
  const ngo = ngos.find((n) => n.id === ngoId) ?? ngos[0]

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
          <p className="mb-1.5 text-sm font-medium">Choose an NGO</p>
          {ngos.length === 0 ? (
            <p className="text-sm text-stone-500">No partner NGO accepts this category yet.</p>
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
        <Button
          className="w-full"
          disabled={title.trim().length < 3 || !ngo}
          onClick={() => {
            donate(title.trim(), category, ngo!.id)
            setTitle('')
          }}
        >
          <HandHeart className="h-4 w-4" /> Donate
        </Button>
      </Card>

      <h2 className="mb-2 font-bold">Your donations</h2>
      {mine.length === 0 ? (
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
                        {state.ngos.find((n) => n.id === d.ngoId)?.name} · {timeAgo(d.createdAt)}
                      </p>
                    </div>
                    <Badge tone={d.status === 'confirmed' ? 'brand' : 'accent'}>{LABEL[d.status]}</Badge>
                  </div>
                  <div className="mt-3 flex gap-1">
                    {STEPS.map((s, i) => (
                      <span key={s} className={clsx('h-1.5 flex-1 rounded-full', i <= step ? 'bg-brand-600' : 'bg-stone-200')} />
                    ))}
                  </div>
                  {d.status !== 'confirmed' && (
                    <button onClick={() => advanceDonation(d.id)} className="mt-2 text-xs font-semibold text-stone-500 hover:text-brand-700">
                      Demo: move to “{LABEL[STEPS[step + 1]]}”
                    </button>
                  )}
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
