// Business rules from PRD v2. Shared by the web app and the API, so every number lives in one place.

export const RULES = {
  protectionRate: 0.05,
  protectionMin: 49,
  protectionMax: 999,
  deliveryFee: 99,
  guaranteeDays: 3, // return window after delivery if the item is significantly different
  cancelFeeRate: 0.3, // after pickup
  cancelFeeMin: 200,
  cancelFeeMax: 4000,
  freeListingsPerMonth: 3,
  extraListingDeposit: 19,
  points: {
    perSaleEachSide: 50,
    perDonation: 100,
    firstVerifiedListing: 50,
    review: 20,
    boostCost: 400,
    boostDays: 7,
    pointsPerRupee: 10,
    maxFeeShare: 0.5,
    expiryMonths: 6,
  },
} as const

export function protectionFee(price: number): number {
  const raw = Math.round(price * RULES.protectionRate)
  return Math.min(RULES.protectionMax, Math.max(RULES.protectionMin, raw))
}

export function cancellationFee(price: number): number {
  return Math.min(RULES.cancelFeeMax, Math.max(RULES.cancelFeeMin, Math.round(price * RULES.cancelFeeRate)))
}

/** Max points a buyer can spend on a fee: 50% of the fee, at 10 points per rupee. */
export function maxPointsForFee(fee: number, balance: number): number {
  const capRupees = Math.floor(fee * RULES.points.maxFeeShare)
  const cap = capRupees * RULES.points.pointsPerRupee
  return Math.max(0, Math.min(cap, Math.floor(balance / 10) * 10))
}

export function pointsToRupees(points: number): number {
  return Math.floor(points / RULES.points.pointsPerRupee)
}

export function addMonths(date: Date, months: number): Date {
  const d = new Date(date)
  d.setMonth(d.getMonth() + months)
  return d
}

const CONTACT_PATTERNS: RegExp[] = [
  /(\+?91[\s-]?)?[6-9]\d{2}[\s-]?\d{3}[\s-]?\d{4}/g, // Indian mobile numbers
  /\b\d[\d\s-]{8,}\d\b/g, // long digit runs
  /[\w.+-]+@[\w-]+\.[\w.]+/g, // emails
  /(https?:\/\/|www\.)\S+/gi, // links
  /\b(wa\.me|whatsapp|insta(gram)?|telegram)\b\S*/gi,
]

/** Contacts stay in the app (PRD v2). Returns the cleaned text and whether anything was hidden. */
export function maskContacts(text: string): { text: string; masked: boolean } {
  let out = text
  for (const re of CONTACT_PATTERNS) out = out.replace(re, '•••')
  return { text: out, masked: out !== text }
}

export function uid(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`
}
