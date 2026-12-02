# BidMart

A managed consumer-to-consumer marketplace for pre-owned goods. Sellers list for free and keep 100% of the price. Buyers negotiate in the app, pay safely, and every order is picked up, quality-checked against the listing, delivered to the door and covered by a 3-day guarantee. BidMart never holds stock.

> **Status:** the web app runs on the API (`backend`, multi-city): OTP login, a city picker for the 20 launch cities, listings with photo upload, live chat and offers over Socket.IO, managed orders, wallet, points, donations and the ops console. Payments (Razorpay), SMS OTP (MSG91), KYC (Aadhaar via DigiLocker, Cashfree) and photo storage (S3/R2) have real adapters, switched on by env; the mocks stay the default for local development. See [backend/README.md](backend/README.md).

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
- One-time verification (Aadhaar via DigiLocker; mock in development), photo upload with "no contact details on photos" rule, category-specific detail fields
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
| Data | Typed API client (`frontend/src/lib/api.ts`); session, city and the Socket.IO connection in `store/AppStore.tsx`; each page loads its own data |
| Business rules | `shared`: fees, limits, points, contact masking, order state machine; used by both the web app and the API |
| API | Express 5, TypeScript, MongoDB (Mongoose, transactions), BullMQ on Redis, Socket.IO, zod; see `backend/README.md` |
| Hosting | Static build; `public/_redirects` for SPA routing on Cloudflare Pages or Netlify |

```
frontend/         React web app (Vite). Talks to the backend only over HTTP and Socket.IO.
  src/
    components/   Layout, ListingCard, OrderTimeline, Trust, ui
    lib/          API client, socket, photo resize/upload, rules, formatting, categories
    pages/        Home, Browse, ItemDetail, Checkout, Orders, OrderDetail,
                  Chats, Sell, MyListings, Account, WalletPoints, Donate, Ops …
    store/        AppStore (session, city, live updates)
backend/          Express + MongoDB + BullMQ + Socket.IO API (see backend/README.md)
shared/           business rules, QC checklists, order state machine, domain types
                  (the only code both sides use, so fees and rules can't drift apart)
```

The frontend and backend are separate apps: each has its own `package.json`, its own scripts,
its own `.env`, and is built and deployed on its own. `npm install` at the repo root installs
both (npm workspaces) and links `shared` into each.

## Run locally

Requires Node 20+. Install once from the repo root:

```bash
npm install
```

### Backend (API on http://localhost:4000)

Needs MongoDB (as a replica set) and Redis; see [backend/README.md](backend/README.md).

```bash
cd backend
cp .env.example .env
npm run seed -- --demo   # 20 cities + demo accounts
npm run dev              # start the API
npm test                 # API tests
npm run build            # production build into backend/dist
```

### Frontend (web on http://localhost:5173)

```bash
cd frontend
npm run dev              # proxies /api to the backend on :4000
npm run build            # type-check + production build into frontend/dist
npm run lint
```

In production set `VITE_API_URL` for the frontend build (see `frontend/.env.example`).

Shortcuts from the repo root also work: `npm run dev` (frontend), `npm run dev:api` (backend),
`npm run build`, `npm test`, `npm run seed -- --demo`.

Sign in with a demo number (buyer `9000000001`, seller `9000000002`, ops `9000000005`) and code `123456`;
the login page lists them in development.

## API

Built in `backend` following the original plan (Node + Express + TypeScript, MongoDB, Redis/BullMQ, Socket.IO), with every city's data kept separate so the marketplace can launch in all major cities. The full action-to-endpoint table, run steps and design notes are in [backend/README.md](backend/README.md).

## Previous version

The original Angular + Express version is in the `main` branch history.

## License

See [LICENSE](LICENSE).
