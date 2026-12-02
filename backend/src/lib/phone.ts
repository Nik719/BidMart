/** Accepts 9876543210, +91 98765 43210, 091-9876543210 ...; returns 919876543210 or null. */
export function normalizeIndianMobile(input: string): string | null {
  const digits = input.replace(/\D/g, '').replace(/^0+/, '')
  const local = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits
  return /^[6-9]\d{9}$/.test(local) ? `91${local}` : null
}
