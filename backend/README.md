# BidMart API

Express 5 + TypeScript + MongoDB (Mongoose) + BullMQ + Socket.IO, following the README's API plan.
Business rules (fees, caps, points, masking), the QC checklists and the order state machine come from
`shared`, the same code the web app uses, so the two can't drift apart.

## Run locally

Needs Node 20+, MongoDB 7+ **as a replica set** (money moves use transactions), and optionally Redis.

```bash
# MongoDB (single-node replica set, initiated automatically) and Redis in Docker, from the repo root
docker compose up -d

npm install                # once, from the repo root (installs backend, frontend and shared)
cd backend
cp .env.example .env
npm run seed -- --demo     # 20 launch cities + demo users/listings
npm run dev                # http://localhost:4000
npm test                   # API tests against the local MongoDB (TEST_MONGO_URL to override)
```

**MongoDB Compass:** connect to `mongodb://localhost:27017/?replicaSet=rs0&directConnection=true`. The app's data is in
the `bidmart` database (tests use `bidmart_test`). Data lives in the `bidmart-mongo-data` Docker volume, so it survives
restarts; `docker compose down -v` wipes it.

```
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
  modules/             one router per area: auth, cities, listings, threads, orders, payments (checkout + webhooks), me, users, donations, admin
  services/ledger.ts   wallet and points (append-only, race-safe)
  providers/           PaymentGateway, SmsSender, KycProvider, FileStorage interfaces; mocks for dev/tests and real
                       adapters: razorpay.ts, msg91.ts, cashfree.ts (DigiLocker KYC), s3.ts (S3 / R2), localDisk.ts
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
| `verifyKyc`, `addBank` | 🔒 `POST /me/kyc` (→ `kycRedirectUrl` to DigiLocker with a real provider), 🔒 `POST /me/kyc/refresh` (after the redirect back to `/sell?kyc=return`), 🔒 `PUT /me/payout-account` `{ method: 'upi', upiId }` or `{ method: 'bank', accountNumber, ifsc, holderName? }` (registered with RazorpayX; only a masked copy is stored) |
| `walletBalance`, `pointsBalance` | 🔒 `GET /me/wallet`, 🔒 `GET /me/points` |
| cities | `GET /cities`, `GET /cities/:id` |
| browse / search / similar | `GET /listings?city=&q=&category=&area=&condition=&minPrice=&maxPrice=&freeProtection=&sort=&page=&limit=&exclude=` |
| `listing` | `GET /listings/:id` (adds seller card, QC checklist, your thread and agreed price) |
| `createListing` | 🔒 `POST /listings` (KYC required; `photos` must be the seller's own uploads). From the 4th listing in an IST calendar month a ₹19 deposit is due: with a real gateway this returns 402 `checkout_required` and the listing goes through `POST /payments/checkout` `{ purpose: 'listing_deposit', listing }` |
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
| `placeOrder` | 🔒 `POST /payments/checkout` `{ purpose: 'order', order: { listingId, payMethod, usePoints, useWallet, address? } }` → `{ id, amount, checkout }`; the browser pays in Razorpay Checkout, then 🔒 `POST /payments/:id/confirm` `{ orderRef, paymentRef, signature }` → `{ status: 'fulfilled', resultId }` (the order id). `GET /payments/:id` for status. `POST /orders` with the same body still works when wallet and points cover everything (or with the mock gateway). Price is the agreed offer or the asking price, never the client's |
| gateway webhooks | `POST /webhooks/payments` (signature-checked raw body): `payment.captured` creates the order if the browser never confirmed; `refund.*` and `payout.*` update the order |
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

## Payments, SMS, KYC and photo storage

Each outside service sits behind an interface in `providers/types.ts` and is picked by env. The mocks stay the
default, so local development and the tests need no accounts. Env validation refuses to start if a chosen
provider is missing a key, and in production it refuses mock providers and Razorpay test keys unless
`ALLOW_MOCK_PROVIDERS=true` (for a staging server).

| Service | Env | Real adapter | What you need |
|---|---|---|---|
| Payments | `PAYMENTS_PROVIDER=razorpay` | Razorpay Checkout (UPI, cards incl. RuPay credit on UPI, netbanking), refunds; seller payouts via RazorpayX | Razorpay account: `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`; a webhook to `https://<api>/webhooks/payments` with events `payment.captured`, `payment.failed`, `refund.processed`, `refund.failed`, `payout.processed`, `payout.reversed`, `payout.failed` and its `RAZORPAY_WEBHOOK_SECRET`; for payouts a RazorpayX current account: `RAZORPAYX_ACCOUNT_NUMBER` |
| SMS OTP | `SMS_PROVIDER=msg91` | MSG91 Flow API with our own hashed code | `MSG91_AUTH_KEY`, and a DLT-approved transactional template with a `##otp##` variable: `MSG91_OTP_TEMPLATE_ID` |
| KYC | `KYC_PROVIDER=cashfree` | Cashfree Secure ID, Aadhaar through DigiLocker consent | `CASHFREE_CLIENT_ID`, `CASHFREE_CLIENT_SECRET`, `CASHFREE_ENV=sandbox\|production`; `WEB_URL` must be https (DigiLocker returns the seller to `WEB_URL/sell?kyc=return`) |
| Photos | `STORAGE_PROVIDER=s3` | Any S3-compatible bucket (AWS S3, Cloudflare R2, DigitalOcean Spaces) | `S3_BUCKET`, `S3_PUBLIC_URL` (CDN or public bucket URL), `S3_ENDPOINT` for R2/Spaces, `S3_ACCESS_KEY_ID`/`S3_SECRET_ACCESS_KEY` (or an instance role) |

How a payment works with Razorpay:

1. `POST /payments/checkout` checks the order (or listing), opens a Razorpay order for the exact amount and stores a
   `PaymentIntent` with the request and a pre-assigned order id.
2. The web app opens Razorpay Checkout. Card and UPI details never reach BidMart.
3. `POST /payments/:id/confirm` checks Razorpay's signature (`order_id|payment_id`, HMAC-SHA256 with the key
   secret), fetches the payment to confirm the amount, captures it if the account uses manual capture, and creates
   the order. If the buyer closes the tab first, the signed `payment.captured` webhook creates it instead. The
   intent moves `created → paid` atomically, so only one of them does the work, and the pre-assigned id makes a
   second order impossible.
4. If the order can't be created (the item sold to someone else while this buyer was paying, or the total
   changed), the payment is refunded in full. A captured payment whose order was never written (crash) is
   finished by the 15-minute sweep.
5. Seller payouts go out through RazorpayX to the fund account created when the seller saved their payout
   account, with an idempotency key per order. Payout and refund webhooks record the outcome on the order;
   reversed or failed payouts are logged for ops.

KYC keeps only the name on the ID and the last 4 Aadhaar digits; the seller consents in DigiLocker, so BidMart
never handles the full Aadhaar number or document images.

Sandbox testing: use `rzp_test_` keys (Razorpay's test cards and `success@razorpay` UPI work), Cashfree's sandbox
credentials, and an MSG91 test template. For webhooks on localhost, expose the API with a tunnel (e.g. ngrok) and
point the Razorpay test-mode webhook at it.

## Not built yet

- Listing reports, and CI.
- PAN verification for high-value sellers (the Cashfree adapter can add `POST /verification/pan` when needed).
