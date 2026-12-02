// 50 demo listings across the launch metros, so browse pages look like a working marketplace.
// Demo data only (loaded by `npm run seed -- --demo`). No photos: the web app shows a category picture.

type Condition = 'like_new' | 'good' | 'fair'
type Category = 'phones' | 'laptops' | 'gaming' | 'cameras' | 'appliances' | 'furniture' | 'cycles' | 'books' | 'other'

/** Demo seller for each city; seed.ts creates these users. */
export const DEMO_SELLERS = [
  { key: 'ravi', phone: '919000000002', name: 'Ravi K.', city: 'bengaluru', area: 'Koramangala', pincode: '560034' },
  { key: 'sneha', phone: '919000000003', name: 'Sneha P.', city: 'mumbai', area: 'Andheri', pincode: '400053' },
  { key: 'priya', phone: '919000000004', name: 'Priya R.', city: 'patna', area: 'Boring Road', pincode: '800001' },
  { key: 'arjun', phone: '919000000007', name: 'Arjun M.', city: 'bengaluru', area: 'Whitefield', pincode: '560066' },
  { key: 'karan', phone: '919000000008', name: 'Karan S.', city: 'delhi', area: 'Saket', pincode: '110017' },
  { key: 'lakshmi', phone: '919000000009', name: 'Lakshmi V.', city: 'hyderabad', area: 'Gachibowli', pincode: '500032' },
  { key: 'aditya', phone: '919000000010', name: 'Aditya D.', city: 'pune', area: 'Baner', pincode: '411045' },
  { key: 'meena', phone: '919000000011', name: 'Meena S.', city: 'chennai', area: 'Adyar', pincode: '600020' },
  { key: 'sourav', phone: '919000000012', name: 'Sourav B.', city: 'kolkata', area: 'Salt Lake', pincode: '700091' },
  { key: 'neha', phone: '919000000013', name: 'Neha G.', city: 'mumbai', area: 'Powai', pincode: '400076' },
] as const

export type SellerKey = (typeof DEMO_SELLERS)[number]['key']

export interface DemoListing {
  seller: SellerKey
  title: string
  category: Category
  price: number
  condition: Condition
  description: string
  details: Record<string, string>
  bill?: boolean
  coverFee?: boolean
  boosted?: boolean
}

const L = (seller: SellerKey, title: string, category: Category, price: number, condition: Condition, description: string, details: Record<string, string>, extra: Partial<DemoListing> = {}): DemoListing => ({ seller, title, category, price, condition, description, details, ...extra })

export const DEMO_LISTINGS: DemoListing[] = [
  // Bengaluru (Ravi, Arjun)
  L('ravi', 'Samsung Galaxy S23, 256 GB, Phantom Black', 'phones', 42000, 'like_new', 'Bought in March, always in a case. Charger and box included.', { Brand: 'Samsung', Model: 'Galaxy S23', Storage: '256 GB', RAM: '8 GB', 'Battery health': '94%' }, { bill: true, boosted: true }),
  L('ravi', 'MacBook Air M1, 8 GB / 256 GB', 'laptops', 52000, 'good', 'Light scratches on the lid, screen and keyboard perfect. 312 battery cycles.', { Brand: 'Apple', Model: 'MacBook Air M1', Processor: 'Apple M1', RAM: '8 GB', Storage: '256 GB SSD', Age: '3 years' }, { bill: true }),
  L('ravi', 'IKEA Poäng armchair, beige cushion', 'furniture', 4500, 'good', 'Comfortable reading chair. Cushion cover washed and clean.', { Material: 'Birch veneer', Size: '68 x 82 cm', Age: '2 years' }),
  L('ravi', 'Philips air fryer HD9252, 4.1 L', 'appliances', 4200, 'like_new', 'Used a handful of times. Basket non-stick coating intact.', { Brand: 'Philips', Capacity: '4.1 L', Age: '8 months', Power: '1400 W' }, { bill: true }),
  L('ravi', 'Canon EOS 1500D with 18-55 mm kit lens', 'cameras', 23000, 'good', 'Great first DSLR. Comes with bag, 32 GB card and spare battery.', { Brand: 'Canon', Model: 'EOS 1500D', 'Shutter count': '8,400', Age: '3 years' }),
  L('ravi', 'Wooden 3-door wardrobe with mirror', 'furniture', 11000, 'fair', 'Sturdy engineered wood. One hinge replaced. Buyer to note size before ordering.', { Material: 'Engineered wood', Size: '6 x 4 ft', Age: '5 years' }),
  L('ravi', 'OnePlus Nord CE 3, 128 GB', 'phones', 14500, 'good', 'Minor scuffs on the frame. Screen guard since day one.', { Brand: 'OnePlus', Model: 'Nord CE 3', Storage: '128 GB', RAM: '8 GB', 'Battery health': '90%' }, { coverFee: true }),
  L('arjun', 'Dell XPS 13 (i7, 16 GB, 512 GB)', 'laptops', 68000, 'like_new', 'Company upgrade, barely used. Dell warranty till next year.', { Brand: 'Dell', Model: 'XPS 13 9315', Processor: 'Intel i7 12th gen', RAM: '16 GB', Storage: '512 GB SSD', Age: '1 year' }, { bill: true, boosted: true }),
  L('arjun', 'Xbox Series S, 512 GB + 1 controller', 'gaming', 22000, 'good', 'Works perfectly. Original box and HDMI cable.', { Brand: 'Microsoft', Model: 'Series S', Controllers: '1', Age: '2 years' }),
  L('arjun', 'Decathlon Rockrider ST 100 MTB', 'cycles', 9500, 'good', 'Size M, front suspension. Rode on weekends only.', { Brand: 'Btwin Rockrider', Size: '27.5 in, M', Gears: '21', Age: '2 years' }),
  L('arjun', 'LG 7 kg front-load washing machine', 'appliances', 15500, 'good', 'Moving out. Inverter motor, no leaks. Pickup from ground floor.', { Brand: 'LG', Capacity: '7 kg', Age: '4 years', Power: '2000 W' }),
  L('arjun', 'Sony WH-1000XM4 noise-cancelling headphones', 'other', 14000, 'like_new', 'Black, with case and cables. Ear pads replaced recently.', { Brand: 'Sony', Age: '2 years' }, { bill: true }),
  L('arjun', 'Herman Miller-style ergonomic office chair', 'furniture', 7500, 'good', 'Mesh back, adjustable lumbar and armrests.', { Material: 'Mesh and steel', Size: 'Standard', Age: '2 years' }),
  L('arjun', 'GATE CSE preparation books (8 books)', 'books', 2200, 'good', 'Made Easy and Ace notes plus previous-year papers. Some pencil marks.', { Exam: 'GATE CSE', Books: '8', Edition: '2024' }),

  // Mumbai (Sneha, Neha)
  L('sneha', 'iPhone 14, 128 GB, Blue', 'phones', 46000, 'like_new', 'Battery 92%. Apple warranty ends in two months. Bill and box.', { Brand: 'Apple', Model: 'iPhone 14', Storage: '128 GB', 'Battery health': '92%', Warranty: '2 months' }, { bill: true, boosted: true }),
  L('sneha', 'Nintendo Switch OLED + 3 games', 'gaming', 26000, 'like_new', 'Mario Kart 8, Zelda BOTW and Animal Crossing included.', { Brand: 'Nintendo', Model: 'Switch OLED', Controllers: '2 Joy-Cons', Age: '1 year' }),
  L('sneha', 'Teak 4-seater dining table with chairs', 'furniture', 18000, 'good', 'Solid teak. Chairs re-cushioned last year.', { Material: 'Teak', Size: '4 seater', Age: '6 years' }),
  L('sneha', 'Samsung 253 L double-door refrigerator', 'appliances', 14000, 'good', 'Frost-free, cools well. Small dent on the side panel.', { Brand: 'Samsung', Capacity: '253 L', Age: '4 years', Power: '3 star' }),
  L('neha', 'Lenovo IdeaPad Slim 5 (Ryzen 7)', 'laptops', 41000, 'good', 'Great for college and coding. Charger and sleeve included.', { Brand: 'Lenovo', Model: 'IdeaPad Slim 5', Processor: 'Ryzen 7 5700U', RAM: '16 GB', Storage: '512 GB SSD', Age: '2 years' }),
  L('neha', 'Fujifilm X-T30 body + 15-45 mm lens', 'cameras', 52000, 'like_new', 'Silver body, low shutter count. Two batteries.', { Brand: 'Fujifilm', Model: 'X-T30', 'Shutter count': '4,200', Age: '2 years' }, { bill: true }),
  L('neha', 'UPSC CSE complete book set (20 books)', 'books', 3500, 'good', 'Laxmikanth, Spectrum, NCERTs and more. A few highlights.', { Exam: 'UPSC CSE', Books: '20', Edition: '2023-24' }, { coverFee: true }),
  L('neha', 'Firefox Bad Attitude 26T cycle', 'cycles', 7000, 'fair', 'Rides fine, needs new grips. Disc brakes.', { Brand: 'Firefox', Size: '26T', Gears: '21', Age: '4 years' }),

  // Delhi NCR (Karan)
  L('karan', 'Google Pixel 7a, 128 GB', 'phones', 24000, 'like_new', 'Coral colour. Box, bill and unused charger.', { Brand: 'Google', Model: 'Pixel 7a', Storage: '128 GB', RAM: '8 GB', 'Battery health': '96%' }, { bill: true, boosted: true }),
  L('karan', 'PlayStation 4 Slim 1 TB + FIFA 23', 'gaming', 15000, 'good', 'Two controllers, one with slight drift.', { Brand: 'Sony', Model: 'PS4 Slim', Controllers: '2', Age: '5 years' }),
  L('karan', 'HP Pavilion x360 2-in-1 (i5)', 'laptops', 33000, 'good', 'Touchscreen, folds into a tablet. Battery holds about 5 hours.', { Brand: 'HP', Model: 'Pavilion x360', Processor: 'Intel i5 11th gen', RAM: '8 GB', Storage: '512 GB SSD', Age: '3 years' }),
  L('karan', 'Voltas 1.5 ton split AC (3 star)', 'appliances', 19000, 'good', 'Serviced in March. Uninstall included; buyer arranges installation.', { Brand: 'Voltas', Capacity: '1.5 ton', Age: '3 years', Power: '3 star' }),
  L('karan', 'Queen size bed with hydraulic storage', 'furniture', 14000, 'good', 'Engineered wood, walnut finish. Mattress not included.', { Material: 'Engineered wood', Size: 'Queen, 5 x 6.5 ft', Age: '3 years' }),
  L('karan', 'JEE Main + Advanced books (HC Verma, Cengage)', 'books', 2800, 'good', 'Full physics, chemistry and maths set. Some solved problems marked.', { Exam: 'JEE', Books: '14', Edition: '2024' }),
  L('karan', 'Kindle Paperwhite (11th gen), 8 GB', 'other', 8500, 'like_new', 'With fabric cover. Warm light, waterproof.', { Brand: 'Amazon', Age: '1 year' }, { bill: true }),

  // Hyderabad (Lakshmi)
  L('lakshmi', 'iPad 9th gen, 64 GB, Wi-Fi', 'phones', 21000, 'good', 'Used for online classes. Comes with a keyboard cover.', { Brand: 'Apple', Model: 'iPad 9th gen', Storage: '64 GB', 'Battery health': '89%' }),
  L('lakshmi', 'ASUS TUF Gaming F15 (RTX 3050)', 'laptops', 55000, 'good', 'i5 11th gen, 144 Hz screen. Plays most games on high.', { Brand: 'ASUS', Model: 'TUF F15', Processor: 'Intel i5 11th gen', RAM: '16 GB', Storage: '512 GB SSD', Age: '2 years' }, { boosted: true }),
  L('lakshmi', 'Prestige induction cooktop + cookware set', 'appliances', 2500, 'like_new', 'Used for a few months in a PG. Includes two vessels.', { Brand: 'Prestige', Capacity: '1 burner', Age: '6 months', Power: '2000 W' }),
  L('lakshmi', '3-seater fabric sofa, grey', 'furniture', 16000, 'good', 'No stains or tears. Cushions firm.', { Material: 'Fabric and wood', Size: '3 seater', Age: '3 years' }),
  L('lakshmi', 'Hercules Roadeo A50 cycle', 'cycles', 6500, 'good', 'Single speed, perfect for short commutes. New tyres.', { Brand: 'Hercules', Size: '26T', Gears: '1', Age: '2 years' }, { coverFee: true }),
  L('lakshmi', 'Sony ZV-1 vlogging camera', 'cameras', 38000, 'like_new', 'With wind muff and extra battery. Ideal for YouTube.', { Brand: 'Sony', Model: 'ZV-1', 'Shutter count': '2,100', Age: '1 year' }, { bill: true }),

  // Pune (Aditya)
  L('aditya', 'Redmi Note 12 Pro, 256 GB', 'phones', 15500, 'good', 'Small crack on the back glass only; screen perfect.', { Brand: 'Xiaomi', Model: 'Redmi Note 12 Pro', Storage: '256 GB', RAM: '8 GB', 'Battery health': '88%' }),
  L('aditya', 'Acer Aspire 7 (Ryzen 5, GTX 1650)', 'laptops', 38000, 'good', 'Good for engineering software and light gaming.', { Brand: 'Acer', Model: 'Aspire 7', Processor: 'Ryzen 5 5500U', RAM: '16 GB', Storage: '512 GB SSD', Age: '2 years' }),
  L('aditya', 'Logitech G29 steering wheel + pedals', 'gaming', 17000, 'like_new', 'Works with PS5, PS4 and PC. Used a few weekends.', { Brand: 'Logitech', Model: 'G29', Controllers: 'Wheel and pedals', Age: '1 year' }),
  L('aditya', 'Microwave oven, IFB 25 L convection', 'appliances', 7000, 'good', 'Grill and convection both work. Includes racks.', { Brand: 'IFB', Capacity: '25 L', Age: '4 years', Power: '900 W' }),
  L('aditya', 'Bookshelf, 5 shelves, white', 'furniture', 3000, 'good', 'Easy to dismantle for transport.', { Material: 'Engineered wood', Size: '5.5 x 2.5 ft', Age: '2 years' }),

  // Chennai (Meena)
  L('meena', 'Vivo V27, 256 GB', 'phones', 22000, 'like_new', 'Colour-changing back, with box and charger.', { Brand: 'Vivo', Model: 'V27', Storage: '256 GB', RAM: '12 GB', 'Battery health': '95%' }, { bill: true }),
  L('meena', 'Godrej Interio steel almirah', 'furniture', 8000, 'good', 'Two doors with locker. Some paint scratches.', { Material: 'Steel', Size: '6.5 x 3 ft', Age: '7 years' }),
  L('meena', 'Bajaj mixer grinder, 750 W, 3 jars', 'appliances', 2200, 'good', 'Strong motor, all jars included.', { Brand: 'Bajaj', Capacity: '3 jars', Age: '2 years', Power: '750 W' }),
  L('meena', 'TNPSC Group 2 study material set', 'books', 1500, 'good', 'Tamil and English medium guides plus model papers.', { Exam: 'TNPSC Group 2', Books: '10', Edition: '2024' }, { coverFee: true }),

  // Kolkata (Sourav)
  L('sourav', 'Nikon D5600 with 18-140 mm lens', 'cameras', 36000, 'good', 'Great travel zoom. Bag, strap and 64 GB card.', { Brand: 'Nikon', Model: 'D5600', 'Shutter count': '15,800', Age: '4 years' }),
  L('sourav', 'Realme Narzo 60, 128 GB', 'phones', 11000, 'good', 'Works perfectly, minor scratches on the back.', { Brand: 'Realme', Model: 'Narzo 60', Storage: '128 GB', RAM: '8 GB', 'Battery health': '91%' }),
  L('sourav', 'Hero Lectro C5 electric cycle', 'cycles', 18000, 'good', 'Battery gives about 25 km per charge. Charger included.', { Brand: 'Hero Lectro', Size: '27.5T', Gears: '1', Age: '2 years' }),

  // Patna (Priya)
  L('priya', 'Samsung Galaxy M34 5G, 128 GB', 'phones', 12500, 'good', 'Big 6000 mAh battery. Box and bill.', { Brand: 'Samsung', Model: 'Galaxy M34 5G', Storage: '128 GB', RAM: '6 GB', 'Battery health': '93%' }, { bill: true }),
  L('priya', 'Study table and chair set', 'furniture', 3500, 'good', 'Compact, fits a hostel room. Chair has a cushion.', { Material: 'Engineered wood', Size: '3 x 2 ft', Age: '2 years' }),
  L('priya', 'Usha table fan, 400 mm', 'appliances', 1200, 'good', 'Three speeds, oscillation works.', { Brand: 'Usha', Capacity: '400 mm', Age: '3 years', Power: '55 W' }),
]
