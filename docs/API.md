# BidMart: API Reference

REST + Socket.IO API in `backend/`. Routers are mounted in `backend/src/app.ts`; each section below names its source file. The frontend's typed client for every endpoint is `frontend/src/lib/api.ts`: change both together.

## 1. Conventions

| Topic | Rule |
|---|---|
| Base URL | Local: `http://localhost:4100` (NIK's machine; code default 4000). From the web app in dev: `/api/*`, proxied by Vite with the `/api` prefix stripped |
| Format | JSON in and out (`express.json`, 100 KB limit). Exceptions: photo upload (raw image body) and webhooks (raw body) |
| Auth | `Authorization: Bearer <jwt>`. Token from `POST /auth/verify`, valid `JWT_TTL` (default 7 days). 🔒 marks endpoints that require it; 👮 ops or admin; 👑 admin only |
| Ids | 24-hex ObjectIds, except city ids (slugs). A malformed id returns `400 invalid_id` |
| Responses | Documents use `id` (never `_id`), include `createdAt`/`updatedAt`. Lists are `{ items: [...] }`; browse adds `page, limit, total, hasMore` |
| Money | Whole rupees (integers). Points are integers |
| Errors | `{ message, code, details? }`. `message` is safe to show users. In non-production, 5xx responses also carry `stack` |
| Not found vs forbidden | Resources the caller may not see return **404**, not 403, so ids cannot be probed |

### Error codes

| HTTP | `code` | Meaning |
|---|---|---|
| 400 | `validation` | Zod or Mongoose validation failed; `details[]` has `{ path, message }` |
| 400 | `invalid_id`, `invalid_json` | Bad ObjectId, unparseable body |
| 400 | `city_required`, `pincode_city`, `bad_photo`, `bad_image`, `own_listing`, `address_required`, `points_cap`, `wallet_cap`, `insufficient_wallet`, `insufficient_points`, `offer_too_high`, `ngo_category`, `holder_name_required`, `nothing_to_pay`, `bad_signature` | Business rule rejected the input (see endpoint) |
| 400 | `otp_expired`, `otp_wrong` | Login |
| 401 | `unauthorized` | Missing, invalid or expired token |
| 402 | `checkout_required` | Real gateway configured: pay through `POST /payments/checkout` instead |
| 402 | `payment_failed` | Gateway declined; buyer not charged |
| 403 | `forbidden` | Signed in but not allowed (KYC missing, wrong role, own offer) |
| 404 | `not_found` | Missing or not visible to the caller |
| 409 | `not_live`, `bad_transition`, `guarantee_over`, `offer_closed`, `cannot_remove`, `cannot_review`, `bad_status`, `done`, `amount_changed`, `refunded`, `conflict` | State changed or does not allow the action |
| 413 | `too_large` | Body over the limit |
| 429 | `otp_too_soon`, `otp_limit`, `otp_locked`; rate limiter | Throttled. The per-IP limiter replies with its own message and `RateLimit` headers (draft-8) |
| 500 | `internal` | Bug. Logged with path |

## 2. Health

`GET /health` → `200 { ok: true }` when MongoDB is connected, else `503 { ok: false }`.

## 3. Auth (`modules/auth.ts`)

| Endpoint | Body | Response |
|---|---|---|
| `POST /auth/otp` | `{ phone }` any Indian mobile format (`9876543210`, `+91 98765 43210`, `09876543210`) | `202 { sent: true, expiresInSec: 300 }` |
| `POST /auth/verify` | `{ phone, code }` 6 digits | `200 { token, user: Me, isNew }`. Creates the user on first login |

Limits: 30 s between codes, 5 codes per phone per hour, 5 wrong attempts lock the code, 20 requests per IP per 15 min across both endpoints. With `DEMO_OTP` set (mock SMS only) every code is that value.

## 4. Profile and "me" (`modules/me.ts`) 🔒

| Endpoint | Body / query | Response |
|---|---|---|
| `GET /me` | | `Me` plus `walletBalance`, `pointsBalance` |
| `PATCH /me` | `{ name?, city?, area?, address? }` (city must be active; address ≥ 10 chars) | `Me` |
| `POST /me/kyc` | | `Me` plus `kycRedirectUrl` (DigiLocker URL with Cashfree; absent with the mock, which verifies at once) |
| `POST /me/kyc/refresh` | | `Me` after checking a `pending` verification with the provider |
| `PUT /me/payout-account` | `{ method: 'upi', upiId }` or `{ method: 'bank', accountNumber, ifsc, holderName? }` | `Me`. Registered with the gateway; only a masked copy is stored |
| `GET /me/wallet` | | `{ balance, entries[≤200] }` |
| `GET /me/points` | | `{ balance, entries[≤200] }` (balance excludes expired points) |
| `GET /me/listings` | | `{ items: Listing & { newOffers }, usedThisMonth, freePerMonth }` |
| `GET /me/orders` | `?role=buyer\|seller\|all` (default all) | `{ items: OrderView[≤100] }` |
| `GET /me/threads` | | `{ items: ThreadView & { lastMessage }[≤100] }` |
| `GET /me/donations` | | `{ items }` with `ngoId` populated (`name`, `area`) |

`Me` = public user fields + `phone`, `address`, `bankAdded`, `payout { method, masked }`, `kyc { status, reason }`, `roles`, `opsCities`, `isAdmin`. Note: `isAdmin` is **true for ops and admin**; check `roles` to tell them apart.

## 5. Cities (`modules/cities.ts`)

| Endpoint | Response |
|---|---|
| `GET /cities` | `{ items: City[] }`, active only, sorted by name |
| `GET /cities/:id` | `City` (returns inactive cities too) |
| 👑 `PUT /admin/cities/:id` | Body `{ name, state, areas?, pincodePrefixes?, active? }`. Upsert; `:id` must be a lowercase slug |

## 6. Listings (`modules/listings.ts`)

### `GET /listings` (optional auth)
Query: `city` (required unless the signed-in user has one, else `400 city_required`), `q`, `category`, `area`, `condition`, `minPrice`, `maxPrice`, `freeProtection=true`, `sellerId`, `exclude`, `sort=relevance|newest|price_asc|price_desc` (default relevance), `page` (1–500), `limit` (1–50, default 20).
Returns `{ items: Listing & { seller: PublicUser }, page, limit, total, hasMore }`. Only `live` listings.
Ranking with `sort=relevance`: up to 3 currently boosted items first (newest listing first), then the rest by text score when `q` is set, else newest first. Pagination continues across that combined list.

### `GET /listings/:id` (optional auth)
Returns the listing plus `seller`, `qcChecklist` (strings), and for a signed-in non-owner `myThreadId` and `agreedPrice`. `pending_review` and `removed` listings are visible only to their seller and to ops of that city (404 for everyone else). Increments `views` for non-owners.

### `POST /listings` 🔒 → `201 Listing`
Body: `title` (5–100), `category`, `price` (int, 100–10,000,000), `condition`, `city?` (defaults to the user's city), `area`, `pincode` (6 digits, must match the city's prefixes), `description?` (≤ 2000), `details?` (≤ 15 keys), `photos?` (≤ 6 URLs from `POST /uploads/photos` by this user), `billAvailable?`, `sellerCoversFee?`, `depositMethod?`.
Requires `kyc.status = verified` (`403`). Created as `pending_review`. From the 4th listing in an IST calendar month a ₹19 deposit is due: the mock gateway charges it here; a real gateway returns `402 checkout_required` and the client must use `POST /payments/checkout` with `purpose: 'listing_deposit'`.

### `POST /listings/:id/boost` 🔒
Seller only, `live` only. Spends 400 points; extends an active boost by 7 days or starts one. Returns the listing.

### `DELETE /listings/:id` 🔒
Seller only, status `pending_review` or `live` (else `409 cannot_remove`). Sets `removed`.

## 7. Photo uploads (`modules/uploads.ts`)

`POST /uploads/photos` 🔒. Body: raw image bytes with `Content-Type: image/jpeg | image/png | image/webp`, ≤ 5 MB. The type is checked from the file's magic bytes, not the header. Stored as `photos/<userId>/<random>.<ext>`. Returns `201 { url }`. Limit 120 uploads per user per hour.
With local storage, files are served at `GET /uploads/photos/...` with immutable caching and `Cross-Origin-Resource-Policy: cross-origin`.

## 8. Users (`modules/users.ts`)

| Endpoint | Response |
|---|---|
| `GET /users/:id` | `PublicUser`: `id, name, city, area, phoneVerified, kycVerified, joinedAt, rating, ratingCount, salesCount, replyMins`. No phone, address or payout |
| `GET /users/:id/reviews` | `{ items: Review[≤50] }`, `buyerId` populated with the buyer's `name` |

## 9. Chat and offers (`modules/threads.ts`) 🔒

| Endpoint | Body | Response |
|---|---|---|
| `POST /threads` | `{ listingId }` | `201 Thread`. Returns the existing thread if there is one. Not for your own or unapproved/removed listings |
| `GET /threads/:id` | | `ThreadView`: thread + `listing` summary + `buyer`, `seller` + `messages[≤500]` oldest first |
| `POST /threads/:id/messages` | `{ text }` (1–1000) | `201 { message, masked }`. Contacts replaced with `•••` |
| `POST /threads/:id/offers` | `{ amount }` | `201 Message` (`kind: 'offer'`). Either party. Listing must be live; amount ≤ asking price; earlier pending offers become `countered` |
| `PATCH /offers/:id` | `{ action: 'accept' }`, `{ action: 'decline' }`, or `{ action: 'counter', amount }` | `{ messages }` created or updated. Cannot answer your own offer. Accept sets `thread.agreedPrice` and posts a system message |

Non-members get 404. Every change emits `message` to the thread room and `thread:updated` to both users.

## 10. Orders (`modules/orders.ts`) 🔒

### `POST /orders` → `201 Order`
Body `{ listingId, payMethod, usePoints (multiple of 10), useWallet, address? }`. Direct placement, used when wallet and points cover the full amount, or with the mock gateway (which charges server-side; `payMethod: 'fail'` simulates a decline). With a real gateway and an amount left to pay it returns `402 checkout_required`.
The server computes: `price` = thread's `agreedPrice` or asking price; `fee` = 0 if the seller covers it, else `protectionFee(price)`; `total = price + fee + 99 − points/10`. Points are capped by `maxPointsForFee`.

### `GET /orders/:id`
`OrderView`: order + `listing { id, title, photos, category, area }` + `buyer`, `seller` (public). Visible to buyer, seller, and ops of the city.

### `PATCH /orders/:id/status`
Body is one of:

| `status` | Extra fields | Actor | Result |
|---|---|---|---|
| `pickup_scheduled` | `slot` (3–80 chars) | seller, ops | Sets `pickupSlot` |
| `picked_up` | | ops | |
| `qc` | `checks: [{ item, pass, note? }]` | ops | All pass → `qc_passed`; any fail → `qc_failed`, full refund, listing back to `live` |
| `out_for_delivery` | | ops | |
| `delivered` | | ops | Sets `deliveredAt`, `settleAfter = +3 days`, schedules settlement |
| `return_picked_up` | | ops | |
| `refunded` | | ops | Return approved: full refund, listing back to `live` |
| `return_rejected` | `note` (3–300) | ops | Completes the order; seller paid |

Disallowed moves return `409 bad_transition`.

### Buyer actions
| Endpoint | Body | Effect |
|---|---|---|
| `POST /orders/:id/confirm` | | `delivered → completed`: payout, +50 points each side, deposit refund to seller wallet, `salesCount + 1` |
| `POST /orders/:id/return` | `{ reason }` (5–500) | `delivered → return_requested`; `409 guarantee_over` after 3 days |
| `POST /orders/:id/cancel` | | Buyer or ops, before delivery. Free before pickup; after pickup `cancellationFee(price)` is kept. Listing back to `live` |
| `POST /orders/:id/review` | `{ stars 1–5, match: yes\|partly\|no, text? }` | `201 Review`. Buyer only, once, after `completed`. +20 points |

### Refund rules (`refundBuyer`)
The buyer gets back everything they paid (price, fees, delivery) minus any cancellation fee. The fee is taken from the gateway part first. The wallet part goes back to the wallet, the gateway part back to the original method (after commit), and spent points are returned with a new 6-month expiry.

## 11. Payments (`modules/payments.ts`)

| Endpoint | Body | Response |
|---|---|---|
| 🔒 `POST /payments/checkout` | `{ purpose: 'order', order: <POST /orders body> }` or `{ purpose: 'listing_deposit', listing: <POST /listings body> }` | `201 { id, purpose, amount, status: 'created', resultId, checkout }`. `400 nothing_to_pay` if nothing is due by gateway |
| 🔒 `GET /payments/:id` | | `{ id, purpose, amount, status, resultId, error? }` (own intents only) |
| 🔒 `POST /payments/:id/confirm` | `{ orderRef, paymentRef, signature }` from the gateway widget | `200` with `status: 'fulfilled'` and `resultId` = new order or listing id; `202` if still `paid` after ~3 s (poll `GET /payments/:id`); `402 payment_failed`; `400 bad_signature`; `409 refunded` when the order could not be created and the money was refunded |
| `POST /webhooks/payments` | Raw gateway body; signature header (`x-razorpay-signature`) | `200 { ok: true }`, `{ ok, duplicate: true }` for repeats, `400 bad_signature` |

`checkout` is `{ provider: 'razorpay', key, order_id, amount (paise), currency, name, description, prefill }` (pass straight to Razorpay Checkout) or `{ provider: 'mock', orderId, amount }`. Mock proof: `paymentRef` of your choice (include `fail` to simulate a decline), `signature = "mock:" + orderRef + "|" + paymentRef`.

Webhook events handled: `payment.captured` (creates the order if the browser never confirmed; ignored if the amount differs), `payment.failed` (logged), `refund.processed` / `refund.failed` (sets `refunds[].status`), `payout.processed` / `payout.reversed` / `payout.failed` (sets `payout.status`, `payout.failure`). The mock gateway accepts webhooks only with header `x-mock-webhook: ok` and a pre-normalised event body (tests only).

## 12. Donations (`modules/donations.ts`)

| Endpoint | Body / query | Response |
|---|---|---|
| `GET /ngos?city=<slug>` | | `{ items }` verified NGOs in the city |
| 🔒 `POST /donations` | `{ title, category, ngoId }` | `201 Donation`. NGO must be verified and accept the category |
| 👮 `POST /admin/donations/:id/advance` | | Moves one step; `confirmed` gives the donor 100 points. `409 done` if already confirmed |

## 13. Ops console (`modules/admin.ts`) 👮

All `/admin/*` routes require ops or admin. Ops see and act only in `opsCities`; `?city=` narrows but never widens that scope.

| Endpoint | Query / body | Response |
|---|---|---|
| `GET /admin/listings` | `city?`, `status?` (default `pending_review`), `page?` | `{ items[≤50] }` oldest first |
| `PATCH /admin/listings/:id` | `{ approve, reason? }` | Works on `pending_review` and `live`. Approve → `live` (first approval for a seller gives +50 points); reject → `removed` |
| `GET /admin/orders` | `city?`, `status?`, `page?` | `{ items: OrderView[≤50] }` oldest first; without `status`, all non-terminal orders |
| `GET /admin/donations` | `city?` | `{ items[≤100] }` not yet confirmed |
| 👑 `PATCH /admin/users/:id/roles` | `{ roles: ['user','ops',...], opsCities? }` | `Me` of that user. City slugs are not validated against `cities` |

## 14. Socket.IO (`realtime/socket.ts`)

Connect to the API origin (in dev via the Vite proxy at `/api/socket.io`) with `auth: { token }`. A bad token fails the handshake with `unauthorized`.

| Direction | Event | Payload | Room |
|---|---|---|---|
| client → server | `thread:join` | `threadId`, ack `(ok: boolean)` | Joins `thread:<id>` if a member |
| client → server | `thread:leave` | `threadId` | |
| server → client | `message` | the `Message` document | `thread:<id>` |
| server → client | `thread:updated` | `{ threadId }` | `user:<buyerId>`, `user:<sellerId>` |
| server → client | `order:updated` | `{ orderId, status }` | `user:<buyerId>`, `user:<sellerId>` |

Events are notifications only. Refetch over REST on reconnect; missed events are not replayed. Ops users are not notified of orders they are not party to; the Ops page refetches its order list on any `order:updated` it does receive.

## 15. Changing the API

1. Validate input with zod via `body()` / `query()`; never read unvalidated `req.body`.
2. Update `frontend/src/lib/api.ts` types and calls in the same change.
3. Add or update an integration test in `backend/test/`.
4. Update this file: endpoint table, error codes, and any new socket event.
