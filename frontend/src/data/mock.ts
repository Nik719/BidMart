import type { Listing, Ngo, Review, Thread, User } from '../types'

// Demo data only. All names, items and prices are invented for this front-end prototype.

const now = Date.now()
const ago = (h: number) => new Date(now - h * 3600_000).toISOString()

export const ME = 'u_me'

export const AREAS = ['Koramangala', 'HSR Layout', 'Indiranagar', 'Whitefield', 'Marathahalli', 'BTM Layout', 'Electronic City', 'Jayanagar']

export const USERS: User[] = [
  { id: ME, name: 'You (demo)', area: 'HSR Layout', phoneVerified: true, kycVerified: false, joinedAt: ago(24 * 20), rating: 0, ratingCount: 0, salesCount: 0, replyMins: 0, bankAdded: false, address: 'Flat 302, 27th Main, HSR Layout Sector 2, Bengaluru 560102' },
  { id: 'u_ravi', name: 'Ravi K.', area: 'Koramangala', phoneVerified: true, kycVerified: true, joinedAt: ago(24 * 90), rating: 4.8, ratingCount: 23, salesCount: 19, replyMins: 12, bankAdded: true },
  { id: 'u_sneha', name: 'Sneha P.', area: 'Indiranagar', phoneVerified: true, kycVerified: true, joinedAt: ago(24 * 45), rating: 4.9, ratingCount: 11, salesCount: 9, replyMins: 8, bankAdded: true },
  { id: 'u_amit', name: 'Amit S.', area: 'Whitefield', phoneVerified: true, kycVerified: true, joinedAt: ago(24 * 12), rating: 4.6, ratingCount: 5, salesCount: 4, replyMins: 25, bankAdded: true },
  { id: 'u_pooja', name: 'Pooja M.', area: 'Jayanagar', phoneVerified: true, kycVerified: true, joinedAt: ago(24 * 200), rating: 4.7, ratingCount: 31, salesCount: 27, replyMins: 40, bankAdded: true },
  { id: 'u_ops', name: 'BidMart Ops (demo)', area: 'Bengaluru', phoneVerified: true, kycVerified: true, joinedAt: ago(24 * 300), rating: 5, ratingCount: 0, salesCount: 0, replyMins: 5, bankAdded: false, isAdmin: true },
]

type Seed = Omit<Listing, 'photos' | 'status' | 'billAvailable' | 'sellerCoversFee' | 'views'> & Partial<Listing>

const L = (x: Seed): Listing => ({ photos: [], status: 'live', billAvailable: false, sellerCoversFee: false, views: 50, ...x })

export const LISTINGS: Listing[] = [
  L({ id: 'l_1001', sellerId: 'u_ravi', title: 'iPhone 13, 128 GB, Midnight', category: 'phones', price: 31500, condition: 'like_new', area: 'Koramangala', pincode: '560034',
    description: 'Used with a case and screen guard from day one. Box and bill included. Selling because I upgraded.',
    details: { Brand: 'Apple', Model: 'iPhone 13', Storage: '128 GB', 'Battery health': '88%', Warranty: 'Expired' }, billAvailable: true, createdAt: ago(5), views: 412, boostedUntil: ago(-48) }),
  L({ id: 'l_1002', sellerId: 'u_amit', title: 'MacBook Air M1, 8 GB / 256 GB', category: 'laptops', price: 48000, condition: 'good', area: 'Whitefield', pincode: '560066',
    description: 'Office laptop replaced by a work-issued one. Two light scratches on the lid; battery cycle count 310.',
    details: { Brand: 'Apple', Model: 'MacBook Air M1', RAM: '8 GB', Storage: '256 GB SSD', Age: '3 years' }, billAvailable: true, sellerCoversFee: true, createdAt: ago(20), views: 520 }),
  L({ id: 'l_1003', sellerId: 'u_sneha', title: 'PlayStation 5 disc edition + 2 controllers', category: 'gaming', price: 36000, condition: 'good', area: 'Indiranagar', pincode: '560038',
    description: 'Moving abroad. Comes with two DualSense controllers and the original box.',
    details: { Brand: 'Sony', Model: 'PS5 Disc', Controllers: '2', Age: '2 years' }, billAvailable: true, createdAt: ago(9), views: 610 }),
  L({ id: 'l_1004', sellerId: 'u_pooja', title: 'Sheesham study table with drawer', category: 'furniture', price: 6500, condition: 'good', area: 'Jayanagar', pincode: '560041',
    description: 'Solid wood, 4 x 2 ft. Small water mark on the top, otherwise sturdy.',
    details: { Material: 'Sheesham wood', Size: '4 x 2 ft', Age: '3 years' }, createdAt: ago(50), views: 130 }),
  L({ id: 'l_1005', sellerId: 'u_amit', title: 'Canon EOS 200D II with 18–55 mm lens', category: 'cameras', price: 38000, condition: 'like_new', area: 'Whitefield', pincode: '560066',
    description: 'Shutter count about 4,200. Includes bag, 64 GB card and spare battery.',
    details: { Brand: 'Canon', Model: 'EOS 200D II', 'Shutter count': '≈4,200', Age: '1.5 years' }, billAvailable: true, createdAt: ago(8), views: 288 }),
  L({ id: 'l_1006', sellerId: 'u_sneha', title: 'Samsung Galaxy S23, 8/256 GB', category: 'phones', price: 39000, condition: 'like_new', area: 'Indiranagar', pincode: '560038',
    description: 'No scratches, always in a case. Samsung Care+ valid for 4 more months.',
    details: { Brand: 'Samsung', Model: 'Galaxy S23', Storage: '256 GB', RAM: '8 GB', 'Battery health': 'Good', Warranty: '4 months' }, billAvailable: true, createdAt: ago(3), views: 340 }),
  L({ id: 'l_1007', sellerId: 'u_ravi', title: 'IFB 6.5 kg front-load washing machine', category: 'appliances', price: 12500, condition: 'good', area: 'Koramangala', pincode: '560034',
    description: 'Working perfectly; moving to a furnished flat. Can share a video of it running.',
    details: { Brand: 'IFB', Capacity: '6.5 kg', Age: '4 years' }, billAvailable: true, createdAt: ago(70), views: 205 }),
  L({ id: 'l_1008', sellerId: 'u_pooja', title: 'Ergonomic office chair, mesh back', category: 'furniture', price: 7800, condition: 'good', area: 'Jayanagar', pincode: '560041',
    description: 'Adjustable lumbar support and armrests. Used for WFH for 2 years.',
    details: { Material: 'Mesh and steel', Size: 'Standard', Age: '2 years' }, createdAt: ago(28), views: 190 }),
  L({ id: 'l_1009', sellerId: 'u_sneha', title: 'Philips air fryer, 4.1 L', category: 'appliances', price: 3900, condition: 'like_new', area: 'Indiranagar', pincode: '560038',
    description: 'Used a handful of times. Box included.',
    details: { Brand: 'Philips', Capacity: '4.1 L', Age: '8 months' }, createdAt: ago(12), views: 98 }),
  L({ id: 'l_1010', sellerId: 'u_amit', title: 'Lenovo ThinkPad E14, Ryzen 5, 16 GB', category: 'laptops', price: 34000, condition: 'good', area: 'Whitefield', pincode: '560066',
    description: 'Great for coding. Charger included, original box lost. Battery lasts about 5 hours.',
    details: { Brand: 'Lenovo', Model: 'ThinkPad E14', Processor: 'Ryzen 5 5625U', RAM: '16 GB', Storage: '512 GB SSD', Age: '2 years' }, createdAt: ago(40), views: 260 }),
  L({ id: 'l_1011', sellerId: 'u_ravi', title: 'Decathlon Riverside 120 hybrid cycle', category: 'cycles', price: 14500, condition: 'good', area: 'Koramangala', pincode: '560034',
    description: 'Serviced last month. Includes lock and bottle holder.',
    details: { Brand: 'Decathlon', Size: 'M', Gears: '9', Age: '2 years' }, createdAt: ago(16), views: 150 }),
  L({ id: 'l_1012', sellerId: 'u_pooja', title: 'Kindle Paperwhite (11th gen)', category: 'other', price: 8500, condition: 'like_new', area: 'Jayanagar', pincode: '560041',
    description: 'With a leather cover. Screen spotless.',
    details: { Brand: 'Amazon', Model: 'Paperwhite 11th gen', Storage: '8 GB', Age: '1 year' }, createdAt: ago(30), views: 175 }),
  L({ id: 'l_1013', sellerId: 'u_ravi', title: 'Queen bed frame, engineered wood', category: 'furniture', price: 9000, condition: 'fair', area: 'Koramangala', pincode: '560034',
    description: 'Dismantled and ready for pickup.', details: { Material: 'Engineered wood', Size: '6.5 x 5 ft', Age: '4 years' }, status: 'sold', createdAt: ago(200), views: 98 }),
]

export const THREADS: Thread[] = [
  {
    id: 't_1', listingId: 'l_1002', buyerId: ME, sellerId: 'u_amit',
    messages: [
      { id: 'm1', from: ME, text: 'Hi, is the MacBook still available? Any dead pixels?', at: ago(6), kind: 'text' },
      { id: 'm2', from: 'u_amit', text: 'Yes, available. No dead pixels; BidMart will check it at pickup anyway.', at: ago(5.5), kind: 'text' },
      { id: 'm3', from: ME, text: '', at: ago(5), kind: 'offer', offer: { amount: 45000, status: 'pending' } },
    ],
  },
]

export const REVIEWS: Review[] = [
  { id: 'r_1', listingId: 'l_0901', orderId: 'o_x1', buyerId: 'u_pooja', sellerId: 'u_ravi', stars: 5, match: 'yes', text: 'Phone exactly as described; the quality check report matched. Delivered in 2 days.', at: ago(30) },
  { id: 'r_2', listingId: 'l_0902', orderId: 'o_x2', buyerId: 'u_sneha', sellerId: 'u_pooja', stars: 4, match: 'partly', text: 'Small dent slightly bigger than in the photos, rest is fine.', at: ago(80), sellerReply: 'Thanks, I now add close-up photos of every dent.' },
  { id: 'r_3', listingId: 'l_0903', orderId: 'o_x3', buyerId: 'u_amit', sellerId: 'u_ravi', stars: 5, match: 'yes', text: 'Smooth pickup and delivery. Item as described.', at: ago(150) },
]

export const NGOS: Ngo[] = [
  { id: 'n_1', name: 'Namma Seva Trust (demo)', area: 'Koramangala', accepts: ['books', 'furniture', 'appliances', 'other'], verified: true },
  { id: 'n_2', name: 'Open Shelf Library (demo)', area: 'Jayanagar', accepts: ['books', 'laptops', 'phones'], verified: true },
  { id: 'n_3', name: 'Common Kitchen Collective (demo)', area: 'Whitefield', accepts: ['appliances', 'furniture', 'other'], verified: true },
]

/** Quality-check items per category, shown on the product page and filled at pickup. */
export const QC_CHECKLIST: Record<string, string[]> = {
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
