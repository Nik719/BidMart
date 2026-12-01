import clsx from 'clsx'
import { BadgeCheck, Camera, ImagePlus, Info, ShieldCheck, X } from 'lucide-react'
import { useState } from 'react'
import type { ChangeEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, Card, Field, inputCls, PageTitle } from '../components/ui'
import { AREAS } from '../data/mock'
import { CATEGORIES, CONDITIONS } from '../lib/categories'
import { rupees } from '../lib/format'
import { RULES, maskContacts, protectionFee } from '../lib/rules'
import { useStore } from '../store/AppStore'
import type { Category, Condition } from '../types'

export default function Sell() {
  const nav = useNavigate()
  const { me, verifyKyc, createListing, listingsThisMonth } = useStore()
  const [category, setCategory] = useState<Category>('phones')
  const [title, setTitle] = useState('')
  const [price, setPrice] = useState('')
  const [condition, setCondition] = useState<Condition>('good')
  const [area, setArea] = useState(AREAS.includes(me.area) ? me.area : AREAS[0])
  const [pincode, setPincode] = useState('')
  const [description, setDescription] = useState('')
  const [details, setDetails] = useState<Record<string, string>>({})
  const [photos, setPhotos] = useState<string[]>([])
  const [bill, setBill] = useState(false)
  const [coverFee, setCoverFee] = useState(false)
  const [confirmPhotos, setConfirmPhotos] = useState(false)
  const [verifying, setVerifying] = useState(false)

  const fields = CATEGORIES.find((c) => c.id === category)!.fields
  const used = listingsThisMonth()
  const deposit = used >= RULES.freeListingsPerMonth ? RULES.extraListingDeposit : 0
  const descMasked = maskContacts(description).masked || maskContacts(title).masked
  const priceNum = Number(price)
  const valid = title.trim().length >= 8 && priceNum >= 100 && /^5\d{5}$/.test(pincode) && description.trim().length >= 20 && photos.length >= 1 && confirmPhotos

  const onPhotos = (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []).slice(0, 6 - photos.length)
    setPhotos([...photos, ...files.map((f) => URL.createObjectURL(f))])
    e.target.value = ''
  }

  if (!me.kycVerified)
    return (
      <div className="mx-auto max-w-lg">
        <PageTitle title="Verify once to start selling" subtitle="Buyers see a “Verified seller” badge on every listing. It takes under 3 minutes." />
        <Card className="space-y-3">
          <p className="flex items-center gap-2 text-sm">
            <BadgeCheck className="h-5 w-5 text-brand-600" /> Phone number verified
          </p>
          <p className="flex items-center gap-2 text-sm text-stone-600">
            <ShieldCheck className="h-5 w-5" /> ID check and selfie match through our KYC partner
          </p>
          <Button
            className="w-full"
            size="lg"
            disabled={verifying}
            onClick={() => {
              setVerifying(true)
              setTimeout(() => {
                verifyKyc()
                setVerifying(false)
              }, 1200)
            }}
          >
            {verifying ? 'Verifying…' : 'Verify now (demo)'}
          </Button>
          <p className="text-xs text-stone-500">Prototype: no documents are uploaded. The real app uses a KYC provider.</p>
        </Card>
      </div>
    )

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
              <div key={p} className="relative">
                <img src={p} alt={`Photo ${i + 1}`} className="aspect-square w-full rounded-xl object-cover" />
                <button onClick={() => setPhotos(photos.filter((x) => x !== p))} className="absolute -top-1.5 -right-1.5 rounded-full bg-stone-800 p-0.5 text-white" aria-label="Remove photo">
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
            {photos.length < 6 && (
              <label className="flex aspect-square cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-stone-300 text-stone-500 hover:border-brand-500">
                <ImagePlus className="h-6 w-6" />
                <span className="text-xs">Add</span>
                <input type="file" accept="image/*" multiple className="hidden" onChange={onPhotos} />
              </label>
            )}
          </div>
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
          <Field label="Area">
            <select className={inputCls} value={area} onChange={(e) => setArea(e.target.value)}>
              {AREAS.map((a) => (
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

        <Button
          size="lg"
          className="w-full"
          disabled={!valid}
          onClick={() => {
            createListing({
              title: maskContacts(title).text,
              category,
              price: priceNum,
              condition,
              area,
              pincode,
              description: maskContacts(description).text,
              details: Object.fromEntries(Object.entries(details).filter(([, v]) => v.trim())),
              photos,
              billAvailable: bill,
              sellerCoversFee: coverFee,
              extraDeposit: deposit || undefined,
            })
            nav('/selling?new=1')
          }}
        >
          {deposit ? `Pay ${rupees(deposit)} deposit and submit` : 'Submit for review'}
        </Button>
        <p className="text-center text-xs text-stone-500">Listings are reviewed within a few hours before they go live.</p>
      </div>
    </div>
  )
}
