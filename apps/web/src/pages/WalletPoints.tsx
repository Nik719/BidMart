import { Coins, Wallet as WalletIcon } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Button, Card, EmptyState, ErrorState, Loading, PageTitle } from '../components/ui'
import { api } from '../lib/api'
import { useResource } from '../lib/useResource'
import { rupees, shortDate } from '../lib/format'
import { RULES } from '../lib/rules'

export function WalletPage() {
  const res = useResource(() => api.wallet(), [])
  const entries = res.data?.entries ?? [] // newest first
  if (res.loading) return <Loading />
  if (res.error) return <ErrorState message={res.error.message} retry={res.reload} />
  return (
    <div className="mx-auto max-w-2xl">
      <PageTitle title="Wallet" subtitle="Refunds land here instantly. Use the balance on your next order." />
      <Card className="mb-4 bg-brand-700 text-white">
        <p className="text-sm text-brand-100">Balance</p>
        <p className="text-3xl font-extrabold">{rupees(res.data?.balance ?? 0)}</p>
        <p className="mt-2 text-xs text-brand-100">Closed wallet: no top-ups, withdrawals or transfers. The balance never expires; if you close your account it goes back to your last payment method.</p>
      </Card>
      {entries.length === 0 ? (
        <EmptyState icon={<WalletIcon className="h-10 w-10" />} title="No wallet activity yet" />
      ) : (
        <ul className="divide-y divide-stone-200 overflow-hidden rounded-2xl border border-stone-200 bg-white">
          {entries.map((e) => (
            <li key={e.id} className="flex items-center justify-between gap-3 p-3 text-sm">
              <span>
                <span className="block">{e.reason}</span>
                <span className="text-xs text-stone-500">{shortDate(e.createdAt)}</span>
              </span>
              <span className={e.amount > 0 ? 'font-semibold text-brand-700' : 'font-semibold'}>
                {e.amount > 0 ? '+' : '−'}
                {rupees(Math.abs(e.amount))}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export function PointsPage() {
  const res = useResource(() => api.points(), [])
  const entries = res.data?.entries ?? [] // newest first
  const soon = entries.filter((p) => p.points > 0 && p.expiresAt && new Date(p.expiresAt).getTime() - Date.now() < 30 * 86400_000 && new Date(p.expiresAt) > new Date())
  const ways = [
    [`${RULES.points.perSaleEachSide}`, 'each side, for every completed sale'],
    [`${RULES.points.perDonation}`, 'per donation confirmed by an NGO'],
    [`${RULES.points.firstVerifiedListing}`, 'for your first verified listing'],
    [`${RULES.points.review}`, 'for a review after a purchase'],
  ]
  if (res.loading) return <Loading />
  if (res.error) return <ErrorState message={res.error.message} retry={res.reload} />
  return (
    <div className="mx-auto max-w-2xl">
      <PageTitle title="Points" subtitle={`Points expire ${RULES.points.expiryMonths} months after you earn them and have no cash value.`} />
      <Card className="mb-4 bg-accent-100">
        <p className="text-sm text-accent-700">Balance</p>
        <p className="text-3xl font-extrabold">{res.data?.balance ?? 0} points</p>
        {soon.length > 0 && <p className="mt-1 text-xs text-accent-700">{soon.reduce((s, p) => s + p.points, 0)} points expire in the next 30 days.</p>}
        <div className="mt-3 flex flex-wrap gap-2">
          <Link to="/selling">
            <Button size="sm">Boost a listing ({RULES.points.boostCost})</Button>
          </Link>
          <Link to="/browse">
            <Button size="sm" variant="secondary">
              Save on fees
            </Button>
          </Link>
        </div>
      </Card>
      <div className="mb-4 grid grid-cols-2 gap-2">
        {ways.map(([n, t]) => (
          <div key={t} className="rounded-2xl border border-stone-200 bg-white p-3">
            <p className="text-lg font-bold text-brand-700">+{n}</p>
            <p className="text-xs text-stone-600">{t}</p>
          </div>
        ))}
      </div>
      <p className="mb-4 text-xs text-stone-500">
        Spend {RULES.points.boostCost} points on a {RULES.points.boostDays}-day boost, or use points for up to 50% of a protection fee ({RULES.points.pointsPerRupee} points = ₹1).
      </p>
      {entries.length === 0 ? (
        <EmptyState icon={<Coins className="h-10 w-10" />} title="No points yet" />
      ) : (
        <ul className="divide-y divide-stone-200 overflow-hidden rounded-2xl border border-stone-200 bg-white">
          {entries.map((e) => {
            const expired = e.points > 0 && e.expiresAt && new Date(e.expiresAt) < new Date()
            return (
              <li key={e.id} className="flex items-center justify-between gap-3 p-3 text-sm">
                <span>
                  <span className="block">{e.reason}</span>
                  <span className="text-xs text-stone-500">
                    {shortDate(e.createdAt)}
                    {e.expiresAt && e.points > 0 && ` · ${expired ? 'expired' : 'expires'} ${new Date(e.expiresAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}`}
                  </span>
                </span>
                <span className={expired ? 'text-stone-400 line-through' : e.points > 0 ? 'font-semibold text-brand-700' : 'font-semibold'}>
                  {e.points > 0 ? '+' : ''}
                  {e.points}
                </span>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
