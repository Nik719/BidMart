// India has one time zone and no daylight saving, so a fixed offset is exact.
const IST_OFFSET_MS = 330 * 60_000

/** Start of the current calendar month in India, as a UTC Date. Free-listing quotas reset at IST midnight. */
export function startOfMonthIST(now = new Date()): Date {
  const ist = new Date(now.getTime() + IST_OFFSET_MS)
  return new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), 1) - IST_OFFSET_MS)
}

export const days = (n: number) => n * 86_400_000
