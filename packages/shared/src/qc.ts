import type { Category } from './types'

/** Quality-check items per category, shown on the product page and filled at pickup. */
export const QC_CHECKLIST: Record<Category, string[]> = {
  phones: ['Screen and touch', 'Battery health matches listing', 'Cameras and Face ID / fingerprint', 'Charging and speakers', 'IMEI not blacklisted', 'Body condition matches photos'],
  laptops: ['Display (no dead pixels)', 'Keyboard and trackpad', 'Battery and charger', 'Ports and Wi-Fi', 'Storage health', 'Body condition matches photos'],
  gaming: ['Powers on and runs a game', 'Controllers pair and charge', 'Disc drive / ports work', 'Not account-locked', 'Body condition matches photos'],
  cameras: ['Shutter count matches listing', 'Sensor and lens free of fungus or scratches', 'Autofocus and all modes', 'Battery and charger', 'Body condition matches photos'],
  appliances: ['Powers on and runs', 'All modes work', 'No leaks or burning smell', 'Body condition matches photos'],
  furniture: ['Structure is sturdy', 'All parts and screws present', 'Surface condition matches photos'],
  cycles: ['Brakes', 'Gears shift smoothly', 'Tyres and tubes', 'Frame has no cracks'],
  books: ['All books present', 'No missing pages', 'Edition matches listing'],
  other: ['Powers on / works as described', 'Accessories included as listed', 'Condition matches photos'],
}

export function qcChecklist(category: string): string[] {
  return QC_CHECKLIST[category as Category] ?? QC_CHECKLIST.other
}
