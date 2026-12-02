import clsx from 'clsx'
import { AlertCircle, BadgeCheck, Camera, ImagePlus, Info, Loader2, RotateCcw, ShieldCheck, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { Button, Card, Field, FormError, inputCls, Loading, PageTitle } from '../components/ui'
import { ApiError, api } from '../lib/api'
import { payWithGateway } from '../lib/gateway'
import { CATEGORIES, CONDITIONS } from '../lib/categories'
import { uploadPhoto } from '../lib/photos'
import { useResource } from '../lib/useResource'
import { rupees } from '../lib/format'
import { RULES, maskContacts, protectionFee } from '../lib/rules'
import { useStore } from '../store/AppStore'
import type { Category, Condition } from '../types'

const MAX_PHOTOS = 6

/** A photo on the form: shown from the local file at once, uploaded in the background. */
interface PhotoSlot {
  key: string
  file: File
  preview: string
  status: 'uploading' | 'done' | 'error'
  url?: string
  error?: string
}

export default function Sell() {
  const { t } = useTranslation()
  const nav = useNavigate()
  const { me, refreshMe, cities, cityId } = useStore()
  // Sell in the city you're browsing; a seller in Patna picks Patna once and the pincode must match it.
  const city = cities.find((c) => c.id === cityId) ?? cities.find((c) => c.id === me?.city)
  const areas = city?.areas ?? []
  const quota = useResource(me?.kycVerified ? () => api.myListings() : null, [me?.kycVerified])
  const [category, setCategory] = useState<Category>('phones')
  const [title, setTitle] = useState('')
  const [price, setPrice] = useState('')
  const [condition, setCondition] = useState<Condition>('good')
  const [area, setArea] = useState('')
  const [pincode, setPincode] = useState('')
  const [description, setDescription] = useState('')
  const [details, setDetails] = useState<Record<string, string>>({})
  const [photos, setPhotos] = useState<PhotoSlot[]>([])
  const [bill, setBill] = useState(false)
  const [coverFee, setCoverFee] = useState(false)
  const [confirmPhotos, setConfirmPhotos] = useState(false)
  const [verifying, setVerifying] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  // Back from DigiLocker (or reopened while a check is pending): fetch the result.
  const kycPending = me?.kyc?.status === 'pending'
  useEffect(() => {
    if (!kycPending) return
    let stop = false
    let tries = 0
    const poll = async () => {
      await api.refreshKyc().catch(() => undefined)
      await refreshMe().catch(() => undefined)
      // DigiLocker can take a few seconds to hand over the document.
      if (!stop && ++tries < 5) setTimeout(() => void poll(), 3000)
    }
    void poll()
    return () => {
      stop = true
    }
  }, [kycPending, refreshMe])

  // Default the area to the seller's own, when it belongs to this city.
  useEffect(() => {
    if (!areas.length) return
    setArea((a) => (areas.includes(a) ? a : me?.area && areas.includes(me.area) ? me.area : areas[0]))
  }, [areas, me?.area])

  // Free the local previews when the page closes.
  const photosRef = useRef(photos)
  photosRef.current = photos
  useEffect(() => () => photosRef.current.forEach((p) => URL.revokeObjectURL(p.preview)), [])

  const fields = CATEGORIES.find((c) => c.id === category)!.fields
  const used = quota.data?.usedThisMonth ?? 0
  const deposit = used >= RULES.freeListingsPerMonth ? RULES.extraListingDeposit : 0
  const descMasked = maskContacts(description).masked || maskContacts(title).masked
  const priceNum = Number(price)
  const pincodeOk = /^\d{6}$/.test(pincode)
  const pincodeInCity = !pincodeOk || !city?.pincodePrefixes.length || city.pincodePrefixes.includes(pincode.slice(0, 3))
  const uploading = photos.some((p) => p.status === 'uploading')
  const uploaded = photos.filter((p) => p.status === 'done')
  const valid =
    !!city && !!area && title.trim().length >= 8 && priceNum >= 100 && pincodeOk && pincodeInCity && description.trim().length >= 20 && uploaded.length >= 1 && !uploading && photos.every((p) => p.status === 'done') && confirmPhotos

  const patchPhoto = (key: string, patch: Partial<PhotoSlot>) => setPhotos((list) => list.map((p) => (p.key === key ? { ...p, ...patch } : p)))
  const startUpload = (slot: PhotoSlot) => {
    patchPhoto(slot.key, { status: 'uploading', error: undefined })
    uploadPhoto(slot.file)
      .then((url) => patchPhoto(slot.key, { status: 'done', url }))
      .catch((e: Error) => patchPhoto(slot.key, { status: 'error', error: e.message }))
  }
  const onPhotos = (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []).filter((f) => f.type.startsWith('image/')).slice(0, MAX_PHOTOS - photos.length)
    e.target.value = ''
    const slots: PhotoSlot[] = files.map((file) => ({ key: `${file.name}-${file.lastModified}-${Math.random()}`, file, preview: URL.createObjectURL(file), status: 'uploading' }))
    setPhotos((list) => [...list, ...slots])
    slots.forEach(startUpload)
  }
  const removePhoto = (slot: PhotoSlot) => {
    URL.revokeObjectURL(slot.preview)
    setPhotos((list) => list.filter((p) => p.key !== slot.key))
  }

  const submit = async () => {
    if (!city) return
    setSubmitting(true)
    setError('')
    try {
      const input = {
        title: title.trim(),
        category,
        price: priceNum,
        condition,
        city: city.id,
        area,
        pincode,
        description: description.trim(),
        details: Object.fromEntries(Object.entries(details).filter(([, v]) => v.trim())),
        photos: uploaded.map((p) => p.url!),
        billAvailable: bill,
        sellerCoversFee: coverFee,
      }
      // The extra-listing deposit is paid in the gateway's window; the listing is created once it's paid.
      const viaGateway = () => payWithGateway({ purpose: 'listing_deposit', listing: input }, 'upi')
      if (deposit) await viaGateway()
      else
        await api.createListing(input).catch((e: unknown) => {
          // The month's free listings ran out in another tab: pay the deposit after all.
          if (e instanceof ApiError && e.code === 'checkout_required') return viaGateway()
          throw e
        })
      nav('/selling?new=1')
    } catch (e) {
      setError((e as Error).message)
      setSubmitting(false)
    }
  }

  if (!me) return null
  if (!me.kycVerified)
    return (
      <div className="mx-auto max-w-lg">
        <PageTitle title="Verify once to start selling" subtitle="Buyers see a “Verified seller” badge on every listing. It takes under 3 minutes." />
        <Card className="space-y-3">
          <p className="flex items-center gap-2 text-sm">
            <BadgeCheck className="h-5 w-5 text-brand-600" /> Phone number verified
          </p>
          <p className="flex items-center gap-2 text-sm text-stone-600">
            <ShieldCheck className="h-5 w-5" /> Aadhaar check through DigiLocker
          </p>
          <Button
            className="w-full"
            size="lg"
            disabled={verifying}
            onClick={async () => {
              setVerifying(true)
              setError('')
              try {
                const r = await api.verifyKyc()
                // Real KYC: the seller consents in DigiLocker, which brings them back to /sell?kyc=return.
                if (r.kycRedirectUrl) return void window.location.assign(r.kycRedirectUrl)
                await refreshMe()
              } catch (e) {
                setError((e as Error).message)
              } finally {
                setVerifying(false)
              }
            }}
          >
            {verifying ? 'Verifying…' : me.kyc?.status === 'rejected' ? 'Try again' : 'Verify with DigiLocker'}
          </Button>
          {me.kyc?.status === 'pending' && <p className="text-sm text-stone-600">Checking your DigiLocker result…</p>}
          <FormError error={error || (me.kyc?.status === 'rejected' ? (me.kyc.reason ?? 'Verification did not go through.') : '')} />
          <p className="text-xs text-stone-500">You sign in to DigiLocker (Government of India) and agree to share your Aadhaar. BidMart keeps only your name and the last 4 digits.</p>
        </Card>
      </div>
    )

  if (quota.loading) return <Loading />

  return (
    <div className="mx-auto max-w-2xl">
      <PageTitle title="Sell an item" subtitle="Free to list, 0% commission. We pick it up, check it and deliver it; you get the full price." />

      <div className={clsx('mb-4 rounded-2xl p-3 text-sm', deposit ? 'bg-accent-100 text-accent-700' : 'bg-brand-50 text-brand-900')}>
        {deposit
          ? `You’ve used your ${RULES.freeListingsPerMonth} free listings this month. This listing needs a ${rupees(deposit)} deposit, refunded when it sells.`
          : `${RULES.freeListingsPerMonth - used} of ${RULES.freeListingsPerMonth} free listings left this month.`}
      </div>

      <div className="space-y-5">
        <Card className="space-y-4">
          <p className="font-semibold">Photos</p>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
            {photos.map((p, i) => (
              <div key={p.key} className="relative">
                <img src={p.preview} alt={`Photo ${i + 1}`} className={clsx('aspect-square w-full rounded-xl object-cover', p.status !== 'done' && 'opacity-50')} />
                {p.status === 'uploading' && (
                  <span className="absolute inset-0 flex items-center justify-center" aria-label="Uploading">
                    <Loader2 className="h-6 w-6 animate-spin text-brand-700" />
                  </span>
                )}
                {p.status === 'error' && (
                  <button onClick={() => startUpload(p)} title={p.error} className="absolute inset-0 flex flex-col items-center justify-center gap-0.5 rounded-xl text-xs font-semibold text-red-700" aria-label="Retry upload">
                    <AlertCircle className="h-5 w-5" />
                    <span className="flex items-center gap-0.5">
                      <RotateCcw className="h-3 w-3" /> Retry
                    </span>
                  </button>
                )}
                {i === 0 && p.status === 'done' && <span className="absolute bottom-1 left-1 rounded bg-black/60 px-1.5 text-[10px] font-semibold text-white">Cover</span>}
                <button onClick={() => removePhoto(p)} className="absolute -top-1.5 -right-1.5 rounded-full bg-stone-800 p-0.5 text-white" aria-label="Remove photo">
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
            {photos.length < MAX_PHOTOS && (
              <label className="flex aspect-square cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-stone-300 text-stone-500 hover:border-brand-500">
                <ImagePlus className="h-6 w-6" />
                <span className="text-xs">Add</span>
                <input type="file" accept="image/*" multiple className="hidden" onChange={onPhotos} />
              </label>
            )}
          </div>
          {photos.find((p) => p.status === 'error') && <p className="text-xs text-red-600">{photos.find((p) => p.status === 'error')!.error} Tap the photo to retry.</p>}
          <div className="flex items-start gap-2 rounded-xl bg-stone-50 p-3 text-xs text-stone-600">
            <Camera className="mt-0.5 h-4 w-4 shrink-0" />
            <span>Add 2–6 clear photos in daylight: front, back, any scratches, and the bill or box if you have it. Photos must not show any text such as phone numbers, emails or links.</span>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={confirmPhotos} onChange={(e) => setConfirmPhotos(e.target.checked)} className="h-4 w-4 accent-brand-700" />
            My photos show the real item and contain no contact details
          </label>
        </Card>

        <Card className="space-y-4">
          <Field label="Category">
            <select className={inputCls} value={category} onChange={(e) => { setCategory(e.target.value as Category); setDetails({}) }}>
              {CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Title" hint="Brand, model and the key spec, e.g. “iPhone 13, 128 GB, blue”">
            <input className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            {fields.map((f) => (
              <Field key={f} label={f}>
                <input className={inputCls} value={details[f] ?? ''} onChange={(e) => setDetails({ ...details, [f]: e.target.value })} />
              </Field>
            ))}
          </div>
          <Field label="Condition">
            <div className="grid grid-cols-3 gap-2">
              {(Object.keys(CONDITIONS) as Condition[]).map((c) => (
                <button key={c} type="button" onClick={() => setCondition(c)} className={clsx('rounded-xl border py-2 text-sm', condition === c ? 'border-brand-600 bg-brand-50 font-semibold' : 'border-stone-300')}>
                  {CONDITIONS[c]}
                </button>
              ))}
            </div>
          </Field>
          <Field label="Description" hint="Age, reason for selling, any defects. Be honest: the item is checked against this at pickup.">
            <textarea className={inputCls} rows={4} value={description} onChange={(e) => setDescription(e.target.value)} />
          </Field>
          {descMasked && (
            <p className="flex items-center gap-1.5 text-xs text-accent-700">
              <Info className="h-4 w-4" /> Phone numbers, emails and links will be hidden. Buyers contact you through BidMart chat.
            </p>
          )}
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={bill} onChange={(e) => setBill(e.target.checked)} className="h-4 w-4 accent-brand-700" />
            I have the bill or original box
          </label>
        </Card>

        <Card className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Price (₹)">
              <input inputMode="numeric" className={inputCls} value={price} onChange={(e) => setPrice(e.target.value.replace(/\D/g, ''))} />
            </Field>
            <Field label="Pickup pincode">
              <input inputMode="numeric" maxLength={6} className={inputCls} value={pincode} onChange={(e) => setPincode(e.target.value.replace(/\D/g, ''))} />
            </Field>
          </div>
          {!pincodeInCity && city && <p className="text-xs text-red-600">This pincode isn’t in {city.name}. Pickup must be in the city you sell in.</p>}
          <Field label="Area" hint={city ? `Selling ${t('city.in', { city: city.name })}. Change the city at the top of the page.` : undefined}>
            <select className={inputCls} value={area} onChange={(e) => setArea(e.target.value)}>
              {areas.map((a) => (
                <option key={a}>{a}</option>
              ))}
            </select>
          </Field>
          <label className="flex items-start gap-2 rounded-xl border border-stone-200 p-3 text-sm">
            <input type="checkbox" checked={coverFee} onChange={(e) => setCoverFee(e.target.checked)} className="mt-0.5 h-4 w-4 accent-brand-700" />
            <span>
              <span className="font-medium">Cover the buyer’s protection fee</span>
              <span className="block text-xs text-stone-500">
                Your listing gets a “Free protection” tag and usually sells faster.{priceNum >= 100 ? ` ${rupees(protectionFee(priceNum))} is taken from your payout.` : ''}
              </span>
            </span>
          </label>
          {priceNum >= 100 && (
            <p className="rounded-xl bg-brand-50 p-3 text-sm text-brand-900">
              You receive <strong>{rupees(coverFee ? priceNum - protectionFee(priceNum) : priceNum)}</strong> after the buyer’s 3-day guarantee ends.
            </p>
          )}
        </Card>

        <FormError error={error} />
        <Button size="lg" className="w-full" disabled={!valid || submitting} onClick={() => void submit()}>
          {submitting ? 'Submitting…' : uploading ? 'Uploading photos…' : deposit ? `Pay ${rupees(deposit)} deposit and submit` : 'Submit for review'}
        </Button>
        <p className="text-center text-xs text-stone-500">Listings are reviewed within a few hours before they go live.</p>
      </div>
    </div>
  )
}
