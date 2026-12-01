import clsx from 'clsx'
import { AlertTriangle, Loader2, X } from 'lucide-react'
import { useEffect } from 'react'
import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

type Variant = 'primary' | 'secondary' | 'ghost' | 'accent' | 'danger'

export function Button({
  variant = 'primary',
  size = 'md',
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md' | 'lg' }) {
  return (
    <button
      {...props}
      className={clsx(
        'inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition disabled:cursor-not-allowed disabled:opacity-50',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600',
        size === 'sm' && 'px-3 py-1.5 text-sm',
        size === 'md' && 'px-4 py-2.5 text-sm',
        size === 'lg' && 'px-5 py-3 text-base',
        variant === 'primary' && 'bg-brand-700 text-white hover:bg-brand-600',
        variant === 'secondary' && 'border border-stone-300 bg-white text-stone-800 hover:bg-stone-50',
        variant === 'ghost' && 'text-brand-700 hover:bg-brand-50',
        variant === 'accent' && 'bg-accent-500 text-stone-900 hover:brightness-95',
        variant === 'danger' && 'border border-red-200 bg-white text-red-700 hover:bg-red-50',
        className,
      )}
    />
  )
}

export function Badge({ children, tone = 'stone', className }: { children: ReactNode; tone?: 'stone' | 'brand' | 'accent' | 'red' | 'sky'; className?: string }) {
  return (
    <span
      className={clsx(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium',
        tone === 'stone' && 'bg-stone-100 text-stone-700',
        tone === 'brand' && 'bg-brand-50 text-brand-700',
        tone === 'accent' && 'bg-accent-100 text-accent-700',
        tone === 'red' && 'bg-red-50 text-red-700',
        tone === 'sky' && 'bg-sky-50 text-sky-700',
        className,
      )}
    >
      {children}
    </span>
  )
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={clsx('rounded-2xl border border-stone-200 bg-white p-4', className)}>{children}</div>
}

export function PageTitle({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <div className="mb-4 flex items-start justify-between gap-3">
      <div>
        <h1 className="text-xl font-bold tracking-tight sm:text-2xl">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-stone-600">{subtitle}</p>}
      </div>
      {action}
    </div>
  )
}

export function EmptyState({ icon, title, text, action }: { icon: ReactNode; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-2xl border border-dashed border-stone-300 bg-white px-6 py-10 text-center">
      <div className="mb-3 text-stone-400">{icon}</div>
      <p className="font-semibold">{title}</p>
      {text && <p className="mt-1 max-w-sm text-sm text-stone-600">{text}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label={title}>
      <button className="absolute inset-0 bg-black/40" aria-label="Close" onClick={onClose} />
      <div className="relative max-h-[90vh] w-full overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:max-w-md sm:rounded-3xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold">{title}</h2>
          <button onClick={onClose} className="rounded-full p-1.5 text-stone-500 hover:bg-stone-100" aria-label="Close">
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-stone-800">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-stone-500">{hint}</span>}
    </label>
  )
}

export const inputCls =
  'w-full rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-sm outline-none placeholder:text-stone-400 focus:border-brand-500 focus:ring-2 focus:ring-brand-100'

export function Row({ label, value, strong }: { label: ReactNode; value: ReactNode; strong?: boolean }) {
  return (
    <div className={clsx('flex items-center justify-between py-1 text-sm', strong && 'border-t border-stone-200 pt-2 text-base font-bold')}>
      <span className={strong ? '' : 'text-stone-600'}>{label}</span>
      <span>{value}</span>
    </div>
  )
}

export function Loading({ label }: { label?: string }) {
  const { t } = useTranslation()
  return (
    <p className="flex items-center justify-center gap-2 p-8 text-sm text-stone-500" role="status">
      <Loader2 className="h-4 w-4 animate-spin" /> {label ?? t('state.loading')}
    </p>
  )
}

/** Shown when a page's data failed to load; `retry` refetches. */
export function ErrorState({ message, retry }: { message?: string; retry?: () => void }) {
  const { t } = useTranslation()
  return (
    <EmptyState
      icon={<AlertTriangle className="h-10 w-10" />}
      title={t('state.error')}
      text={message}
      action={retry && <Button variant="secondary" onClick={retry}>{t('state.retry')}</Button>}
    />
  )
}

/** Inline error under a form or button. */
export function FormError({ error }: { error?: string }) {
  if (!error) return null
  return (
    <p className="text-sm text-red-600" role="alert">
      {error}
    </p>
  )
}
