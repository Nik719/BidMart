# BidMart API

Express 5 + TypeScript + MongoDB (Mongoose) + BullMQ + Socket.IO, following the README's API plan.
Business rules (fees, caps, points, masking), the QC checklists and the order state machine come from
`shared`, the same code the web app uses, so the two can't drift apart.

## Run locally

Needs Node 20+, MongoDB 7+ **as a replica set** (money moves use transactions), and optionally Redis.

```bash
# one-off: a single-node replica set and Redis in Docker
docker run -d --name bidmart-mongo -p 27017:27017 mongo:7 --replSet rs0 --bind_ip_all
docker exec bidmart-mongo mongosh --eval 'rs.initiate({_id:"rs0",members:[{_id:0,host:"localhost:27017"}]})'
docker run -d --name bidmart-redis -p 6379:6379 redis:7

npm install                # once, from the repo root (installs backend, frontend and shared)
cd backend
cp .env.example .env
npm run seed -- --demo     # 20 launch cities + demo users/listings
npm run dev                # http://localhost:4000
npm test                   # API tests against the local MongoDB (TEST_MONGO_URL to override)
npm run build && npm start # production build and run
```

Demo logins (code `123456` while `DEMO_OTP` is set): buyer `9000000001`, sellers `9000000002`
(Bengaluru), `9000000003` (Mumbai), `9000000004` (Patna), ops for Bengaluru `9000000005`, admin `9000000006`.

## Layout

```
backend/src/
  config/env.ts        env validation (fails fast on bad config)
  db/                  connection, withTxn() transaction helper
  models/              Mongoose schemas + indexes (City, User, Listing, Thread/Message, Order, ledgers, Review, Ngo/Donation, Otp)
  middleware/          JWT auth + role/city checks, zod validation, error shape { message, code }
  modules/             one router per area: auth, cities, listings, threads, orders, me, users, donations, admin
  services/ledger.ts   wallet and points (append-only, race-safe)
  providers/           PaymentGateway, SmsSender, KycProvider, FileStorage interfaces + mock / local-disk implementations
  jobs/settlement.ts   guarantee-expiry payout (BullMQ delayed job, plus a 15-minute safety sweep)
  realtime/socket.ts   Socket.IO rooms per user and per chat thread
  seed/                launch cities and demo data
```

## Endpoints

Store action in `frontend/src/store/AppStore.tsx` → endpoint. 🔒 = needs `Authorization: Bearer <token>`.

| Front-end action | Endpoint |
|---|---|
| `login` | `POST /auth/otp` `{ phone }`, `POST /auth/verify` `{ phone, code }` → `{ token, user, isNew }` |
| `me`, `setAddress` | 🔒 `GET /me` (with wallet and points balances), 🔒 `PATCH /me` `{ name, city, area, address }` |
| `verifyKyc`, `addBank` | 🔒 `POST /me/kyc`, 🔒 `PUT /me/payout-account` `{ method: 'upi', upiId }` or `{ method: 'bank', accountNumber, ifsc }` |
| `walletBalance`, `pointsBalance` | 🔒 `GET /me/wallet`, 🔒 `GET /me/points` |
| cities | `GET /cities`, `GET /cities/:id` |
| browse / search / similar | `GET /listings?city=&q=&category=&area=&condition=&minPrice=&maxPrice=&freeProtection=&sort=&page=&limit=&exclude=` |
| `listing` | `GET /listings/:id` (adds seller card, QC checklist, your thread and agreed price) |
| `createListing` | 🔒 `POST /listings` (KYC required; ₹19 deposit charged from the 4th listing in an IST calendar month; `photos` must be the seller's own uploads) |
| photo upload | 🔒 `POST /uploads/photos` with the image as the raw body (`image/jpeg`, `png` or `webp`, ≤ 5 MB, checked by its bytes) → `{ url }`. The web app shrinks photos to 1600 px JPEG first. |
| `boostListing` | 🔒 `POST /listings/:id/boost` (400 points, 7 days, extends an active boost) |
| remove listing | 🔒 `DELETE /listings/:id` |
| `listingsThisMonth`, My listings | 🔒 `GET /me/listings` (with `newOffers` per listing) |
| `user` | `GET /users/:id`, `GET /users/:id/reviews` |
| `startThread` | 🔒 `POST /threads` `{ listingId }` (returns the existing thread if there is one) |
| chats | 🔒 `GET /me/threads`, 🔒 `GET /threads/:id` |
| `sendMessage` | 🔒 `POST /threads/:id/messages` `{ text }` → `{ message, masked }` |
| `makeOffer` | 🔒 `POST /threads/:id/offers` `{ amount }` |
| `respondOffer` | 🔒 `PATCH /offers/:id` `{ action: 'accept' \| 'decline' }` or `{ action: 'counter', amount }` |
| `placeOrder` | 🔒 `POST /orders` `{ listingId, payMethod, usePoints, useWallet, address? }` (price is the agreed offer or the asking price, never the client's) |
| order page | 🔒 `GET /orders/:id`, 🔒 `GET /me/orders?role=buyer\|seller` |
| `schedulePickup`, `markPickedUp`, `submitQc`, `markOutForDelivery`, `markDelivered`, `markReturnPickedUp`, `refundReturn` | 🔒 `PATCH /orders/:id/status` with `status` = `pickup_scheduled` (+`slot`), `picked_up`, `qc` (+`checks`), `out_for_delivery`, `delivered`, `return_picked_up`, `refunded`, or `return_rejected` (+`note`) |
| `confirmReceived`, `requestReturn`, `cancelOrder` | 🔒 `POST /orders/:id/confirm`, `/return` `{ reason }`, `/cancel` |
| `addReview` | 🔒 `POST /orders/:id/review` `{ stars, match, text }` |
| guarantee expiry → seller payout | BullMQ job at `deliveredAt + 3 days` (`jobs/settlement.ts`) |
| `donate` | `GET /ngos?city=`, 🔒 `POST /donations`, 🔒 `GET /me/donations` |
| `advanceDonation` | 🔒 ops `POST /admin/donations/:id/advance` |
| Ops console | 🔒 ops `GET /admin/listings?status=&city=`, `PATCH /admin/listings/:id` `{ approve, reason }`, `GET /admin/orders?status=&city=`, `GET /admin/donations` |
| city and staff setup | 🔒 admin `PUT /admin/cities/:id`, `PATCH /admin/users/:id/roles` `{ roles, opsCities }` |

Who may move an order where is the table in `shared/src/orderFlow.ts`.

**Socket.IO** (same origin, `auth: { token }`): every user is in `user:<id>` and gets `order:updated` and
`thread:updated`; emit `thread:join` with a thread id (ack `true` if you're a member) to receive `message` events.

## Multi-city design

- `City` documents (slug ids like `patna`) hold the state, areas and pincode prefixes. 20 cities are seeded; adding
  one is a `PUT /admin/cities/:id`, no deploy.
- Every listing, thread, order, NGO and donation stores its `city`; browse and ops queries are always city-scoped
  and indexed on `{ city, status, ... }`. That also makes `city` the natural shard key later.
- Ops staff have `opsCities` and can only see and act on their cities; `admin` sees everything.
- Listings are rejected if the pincode doesn't belong to the chosen city.

## Money and safety

- Every money move (order, refund, payout, points, wallet) runs in a MongoDB transaction; gateway calls happen
  after commit and are retried by the sweep if they fail.
- Wallet and points are append-only ledgers. Concurrent spends by one user are serialised, so a balance can't be
  spent twice (tested).
- Two buyers paying for the same item at once: one gets the order, the other is refunded at once (tested).
- Refunds: the wallet part goes back to the wallet, the card/UPI part to the original method, spent points are
  returned; a cancellation fee is taken from the card/UPI part first.
- OTP: codes are hashed, expire after 5 minutes, 30-second resend gap, 5 per hour per phone, 5 wrong tries lock,
  plus a per-IP limit. `DEMO_OTP` is refused when `NODE_ENV=production`.
- Contacts are masked in listing text, chat, return reasons and reviews.

## Changes from the prototype's behaviour

- The "first listing" 50 points are given when ops approves the seller's first listing, not on submit, so rejected
  spam earns nothing.
- A new offer marks any earlier pending offer in the thread as `countered`, and offers can't exceed the asking price.
- Refunds go back to the original payment method (the prototype put everything in the wallet for visibility).
- When the seller covers the buyer's fee, the fee is taken from the payout (as the Sell page already says).

## Not built yet

- Real providers: payment gateway with marketplace split and webhooks (e.g. Razorpay Route), SMS (e.g. MSG91), KYC.
  Each is one class implementing the interface in `providers/types.ts`.
- Object storage for photos: today `STORAGE_PROVIDER=local` keeps them on the API server's disk (`UPLOAD_DIR`,
  served at `PUBLIC_URL/uploads/...`). With more than one API server, add an S3/R2 adapter for `FileStorage`.
- Listing reports, and CI.
