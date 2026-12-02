import clsx from 'clsx'
import { Home, MessageCircle, PlusCircle, Search, ShieldCheck, User } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { setLanguage } from '../i18n'
import { useStore } from '../store/AppStore'
import { CityButton, CityPicker } from './CityPicker'

export function Logo() {
  return (
    <Link to="/" className="flex items-center gap-2 font-extrabold tracking-tight text-brand-700">
      <img src="/favicon.svg" alt="" className="h-8 w-8" />
      <span className="text-lg">BidMart</span>
    </Link>
  )
}

function SearchBox({ className }: { className?: string }) {
  const { t } = useTranslation()
  const nav = useNavigate()
  const [q, setQ] = useState('')
  const submit = (e: FormEvent) => {
    e.preventDefault()
    nav(`/browse?q=${encodeURIComponent(q.trim())}`)
  }
  return (
    <form onSubmit={submit} className={clsx('relative', className)} role="search">
      <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-stone-400" />
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder={t('common.search')}
        aria-label="Search"
        className="w-full rounded-full border border-stone-200 bg-stone-100 py-2 pr-4 pl-9 text-sm outline-none focus:border-brand-500 focus:bg-white"
      />
    </form>
  )
}

export function Layout() {
  const { t, i18n } = useTranslation()
  const { chatDot, clearChatDot } = useStore()
  const { pathname } = useLocation()
  const onChats = pathname.startsWith('/chats')
  useEffect(() => {
    if (onChats) clearChatDot()
  }, [onChats, chatDot, clearChatDot])
  const nav = [
    { to: '/', label: t('nav.home'), icon: Home, end: true },
    { to: '/browse', label: t('nav.browse'), icon: Search },
    { to: '/sell', label: t('nav.sell'), icon: PlusCircle },
    { to: '/chats', label: t('nav.chats'), icon: MessageCircle, badge: chatDot && !onChats },
    { to: '/account', label: t('nav.account'), icon: User },
  ]
  return (
    <div className="min-h-dvh pb-20 md:pb-0">
      <header className="sticky top-0 z-30 border-b border-stone-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-2.5">
          <Logo />
          <CityButton />
          <SearchBox className="hidden flex-1 md:block md:max-w-md" />
          <nav className="ml-auto hidden items-center gap-1 md:flex" aria-label="Main">
            {nav.slice(1).map((n) => (
              <NavLink
                key={n.to}
                to={n.to}
                className={({ isActive }) => clsx('rounded-lg px-3 py-2 text-sm font-medium', isActive ? 'bg-brand-50 text-brand-700' : 'text-stone-700 hover:bg-stone-100')}
              >
                {n.label}
              </NavLink>
            ))}
          </nav>
          <button
            onClick={() => setLanguage(i18n.language === 'hi' ? 'en' : 'hi')}
            className="ml-auto rounded-full border border-stone-200 px-2.5 py-1 text-xs font-semibold text-stone-700 md:ml-0"
            aria-label="Switch language"
          >
            {i18n.language === 'hi' ? 'EN' : 'हिं'}
          </button>
        </div>
        <div className="px-4 pb-2.5 md:hidden">
          <SearchBox />
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-5">
        <Outlet />
      </main>
      <CityPicker />

      <footer className="mx-auto hidden max-w-6xl border-t border-stone-200 px-4 py-6 text-sm text-stone-500 md:block">
        <div className="flex flex-wrap items-center gap-4">
          <span className="flex items-center gap-1.5 font-medium text-stone-700">
            <ShieldCheck className="h-4 w-4 text-brand-600" /> {t('common.moneyBack')}
          </span>
          <Link to="/how-it-works" className="hover:underline">How it works</Link>
          <Link to="/policies" className="hover:underline">Delivery, returns &amp; cancellations</Link>
          <Link to="/safety" className="hover:underline">Safety</Link>
          <span className="ml-auto">Test mode: payments, SMS and ID checks are simulated</span>
        </div>
      </footer>

      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-stone-200 bg-white md:hidden" aria-label="Main">
        <div className="grid grid-cols-5">
          {nav.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              end={n.end}
              className={({ isActive }) => clsx('relative flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium', isActive ? 'text-brand-700' : 'text-stone-500')}
            >
              <n.icon className="h-5 w-5" />
              {n.label}
              {!!n.badge && <span className="absolute top-1 right-[calc(50%-18px)] h-2 w-2 rounded-full bg-accent-500" />}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  )
}
