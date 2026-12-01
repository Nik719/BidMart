# BidMart

A managed consumer-to-consumer marketplace for pre-owned goods. Sellers list for free and keep 100% of the price. Buyers negotiate in the app, pay safely, and every order is picked up, quality-checked against the listing, delivered to the door and covered by a 3-day guarantee. BidMart never holds stock.

> **Status:** v2 front-end prototype (Bengaluru pilot). All data is demo data stored in the browser; no real payments, SMS or KYC. The Node.js API is the next milestone (see [API plan](#api-plan)).

## Features

**Buying**
- Browse and search with category chips, area, price, condition and "Free protection" filters; boosted listings are lifted (max 3 per page)
- Product page with category details, seller card (rating, sales, reply time, verified badge), per-category quality-check list, seller reviews, report button, similar items
- Make an offer, counter-offer, accept or decline inside chat; phone numbers, emails and links are masked automatically
- Checkout with price breakdown (5% buyer protection, min ₹49 / max ₹999, plus ₹99 delivery), points (up to 50% of the fee), wallet balance and UPI / RuPay credit card on UPI / cards / net banking (simulated gateway)

**Managed order flow**
`placed → pickup scheduled → picked up → quality check → out for delivery → delivered → completed`
- Seller picks a pickup slot; ops runs a category checklist; a failed check refunds the buyer in full
- 3-day guarantee: the buyer taps "All good" or requests a return (significantly different from the listing); returns are collected, checked and refunded
- Free cancellation before pickup; 30% cancellation fee after pickup (min ₹200, max ₹4,000)
- The seller is paid only when the guarantee ends; then both sides earn points and the buyer can review

**Selling**
- One-time verification (mock KYC), photo upload with "no contact details on photos" rule, category-specific detail fields
- 3 free listings a month, then a ₹19 deposit refunded when the item sells
- Option to cover the buyer's fee for a "Free protection" tag; live payout preview
- My listings with status, new-offer counts and 7-day boosts paid with points

**Account**
- Phone OTP login (demo code `123456`), delivery address, payout account
- Closed wallet for refunds (no top-ups or withdrawals)
- Points ledger with 6-month expiry: 50 per completed sale (each side), 100 per NGO-confirmed donation, 50 for the first listing, 20 per review
- Donations to verified NGOs with a listed → assigned → collected → confirmed tracker
- Ops console: listing review queue and order pipeline
- Hindi / English toggle, mobile-first layout with bottom navigation, lazy-loaded routes

## Try the full flow

1. Log in with any 10-digit mobile number and code `123456`.
2. Open an item → **Buy now** → pay (test mode).
3. On the order page, use the **Demo shortcut** card to move it through pickup, quality check and delivery.
4. Tap **All good** to pay the seller, or **Request return** to see the refund path.
5. In **Account → Demo controls**, switch to a seller (to accept offers, schedule pickups) or the **Ops team** (to approve listings).

## Tech

| Area | Choice |
|---|---|
| UI | React 19, TypeScript, Vite, Tailwind CSS v4, lucide-react icons |
| Routing | React Router (lazy-loaded routes) |
| i18n | i18next (English, Hindi) |
| State | React context store (`apps/web/src/store/AppStore.tsx`) persisted to `localStorage`; every action maps to a future API endpoint |
| Business rules | `apps/web/src/lib/rules.ts`: fees, limits, points, contact masking (to be shared with the backend) |
| Hosting | Static build; `public/_redirects` for SPA routing on Cloudflare Pages or Netlify |

```
apps/
  web/            React front end
    src/
      components/ Layout, ListingCard, OrderTimeline, Trust, ui
      data/       demo users, listings, reviews, NGOs, quality-check lists
      lib/        rules (fees, points, masking), formatting, categories
      pages/      Home, Browse, ItemDetail, Checkout, Orders, OrderDetail,
                  Chats, Sell, MyListings, Account, WalletPoints, Donate, Ops …
      store/      AppStore (state + actions)
```

## Run locally

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # type-check + production build
```

Requires Node 20+.

## API plan

Next milestone: `apps/api` (Node + Express + TypeScript, MongoDB, Redis/BullMQ, Socket.IO).

| Front-end action | Endpoint |
|---|---|
| `login` | `POST /auth/otp`, `POST /auth/verify` |
| `createListing`, `moderateListing`, `boostListing` | `POST /listings`, `PATCH /admin/listings/:id`, `POST /listings/:id/boost` |
| `startThread`, `sendMessage`, `makeOffer`, `respondOffer` | `POST /threads`, `POST /threads/:id/messages`, `POST /threads/:id/offers`, `PATCH /offers/:id` (Socket.IO for live updates) |
| `placeOrder` | `POST /orders` (payment gateway order with held settlement) |
| `schedulePickup`, `markPickedUp`, `submitQc`, `markOutForDelivery`, `markDelivered` | `PATCH /orders/:id/status` (role-checked) |
| `confirmReceived`, `requestReturn`, `cancelOrder` | `POST /orders/:id/confirm`, `/return`, `/cancel` |
| guarantee expiry → seller payout | BullMQ job 72 h after delivery |
| wallet, points, donations | `GET /me/wallet`, `GET /me/points`, `POST /donations` |

## Previous version

The original Angular + Express version is in the `main` branch history.

## License

See [LICENSE](LICENSE).
