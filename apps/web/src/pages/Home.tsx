import { ArrowRight, HandHeart, Handshake, PackageCheck, Tag } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { isBoosted, ListingCard } from '../components/ListingCard'
import { TrustStrip } from '../components/Trust'
import { Button } from '../components/ui'
import { CATEGORIES } from '../lib/categories'
import { useStore } from '../store/AppStore'

const STEPS = [
  { icon: Tag, title: 'Make an offer', text: 'Buy at the listed price or send an offer. All price talk stays in the app.' },
  { icon: Handshake, title: 'We pick it up', text: 'Once the price is agreed, we collect the item from the seller.' },
  { icon: PackageCheck, title: 'Checked and delivered', text: 'Our checklist confirms it matches the listing, then it comes to your door.' },
  { icon: HandHeart, title: '3 days to be sure', text: 'Significantly different? Return it for a full refund. Otherwise the seller gets paid.' },
]

export default function Home() {
  const { t } = useTranslation()
  const { state } = useStore()
  const live = state.listings
    .filter((l) => l.status === 'live')
    .sort((a, b) => Number(isBoosted(b)) - Number(isBoosted(a)) || +new Date(b.createdAt) - +new Date(a.createdAt))
  const sold = state.listings.filter((l) => l.status === 'sold').length + 1240

  return (
    <div className="space-y-8">
      <section className="overflow-hidden rounded-3xl bg-brand-700 px-5 py-8 text-white sm:px-10 sm:py-12">
        <p className="mb-3 inline-flex rounded-full bg-white/15 px-3 py-1 text-xs font-semibold">Now live in Bengaluru · 0% seller commission</p>
        <h1 className="max-w-xl text-3xl leading-tight font-extrabold sm:text-4xl">{t('home.title')}</h1>
        <p className="mt-3 max-w-lg text-brand-100">{t('home.subtitle')}</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link to="/browse">
            <Button variant="accent" size="lg">
              {t('home.browseCta')} <ArrowRight className="h-4 w-4" />
            </Button>
          </Link>
          <Link to="/sell">
            <Button variant="secondary" size="lg" className="border-white/30 bg-white/10 text-white hover:bg-white/20">
              {t('home.sellCta')}
            </Button>
          </Link>
        </div>
        <p className="mt-6 text-sm text-brand-100">{sold.toLocaleString('en-IN')} items sold · average seller rating 4.8 (demo numbers)</p>
      </section>

      <TrustStrip />

      <section>
        <h2 className="mb-3 text-lg font-bold">{t('home.categories')}</h2>
        <div className="scrollbar-none -mx-4 flex gap-3 overflow-x-auto px-4 sm:mx-0 sm:grid sm:grid-cols-5 sm:px-0 lg:grid-cols-9">
          {CATEGORIES.map((c) => (
            <Link key={c.id} to={`/browse?cat=${c.id}`} className="flex w-20 shrink-0 flex-col items-center gap-1.5 text-center sm:w-auto">
              <span className={`flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br ${c.tint}`}>
                <c.icon className="h-6 w-6" />
              </span>
              <span className="text-xs font-medium text-stone-700">{c.label}</span>
            </Link>
          ))}
        </div>
      </section>

      <section>
        <div className="mb-3 flex items-end justify-between">
          <h2 className="text-lg font-bold">{t('home.fresh')}</h2>
          <Link to="/browse" className="text-sm font-semibold text-brand-700">
            See all
          </Link>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {live.slice(0, 8).map((l) => (
            <ListingCard key={l.id} listing={l} />
          ))}
        </div>
      </section>

      <section className="rounded-3xl border border-stone-200 bg-white p-5 sm:p-8">
        <h2 className="mb-5 text-lg font-bold">{t('home.how')}</h2>
        <ol className="grid gap-5 sm:grid-cols-4">
          {STEPS.map((s, i) => (
            <li key={s.title}>
              <span className="mb-2 flex h-10 w-10 items-center justify-center rounded-xl bg-accent-100 text-accent-700">
                <s.icon className="h-5 w-5" />
              </span>
              <p className="font-semibold">
                {i + 1}. {s.title}
              </p>
              <p className="mt-1 text-sm text-stone-600">{s.text}</p>
            </li>
          ))}
        </ol>
        <Link to="/policies" className="mt-5 inline-block text-sm font-semibold text-brand-700">
          Read delivery, return and cancellation policies →
        </Link>
      </section>

      <section className="flex flex-col items-start gap-3 rounded-3xl bg-accent-100 p-5 sm:flex-row sm:items-center sm:p-8">
        <HandHeart className="h-10 w-10 text-accent-700" />
        <div className="flex-1">
          <p className="font-bold">Have things you don’t use?</p>
          <p className="text-sm text-stone-700">Donate them to verified NGOs and earn 100 points per confirmed donation.</p>
        </div>
        <Link to="/donate">
          <Button variant="primary">Donate an item</Button>
        </Link>
      </section>
    </div>
  )
}
