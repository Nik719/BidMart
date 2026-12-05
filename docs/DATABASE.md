# BidMart: Database

MongoDB 7, accessed through Mongoose 9. Schemas live in `backend/src/models/`; this document explains them. If a field here disagrees with a schema file, the schema file is right and this document needs fixing.

## 1. Deployment requirements

- **Must be a replica set**, even with one node. Every money move uses a multi-document transaction (`withTxn`), and MongoDB only supports transactions on replica sets. A standalone `mongod` fails at the first order with "Transaction numbers are only allowed on a replica set member or mongos".
- Local: `docker compose up -d` starts `bidmart-mongo` (mongo:7, `--replSet rs0`, volume `bidmart-mongo-data`); its healthcheck runs `rs.initiate` on first start.
- Connection strings:
  - App: `mongodb://localhost:27017/bidmart?replicaSet=rs0&directConnection=true`
  - Compass: `mongodb://localhost:27017/?replicaSet=rs0&directConnection=true`
  - Tests: `TEST_MONGO_URL`, default `mongodb://localhost:27017/bidmart_test?replicaSet=rs0`. The test setup **drops this database** before each test file.

## 2. Conventions

| Convention | Detail |
|---|---|
| Timestamps | Every schema using `baseOptions` (`models/options.ts`) has `createdAt` and `updatedAt`. `Otp` and `WebhookEvent` do not use it. |
| JSON shape | `toJSON` renames `_id` to `id` (string), removes `__v`, flattens `Map` fields. API responses therefore use `id`, never `_id`. |
| Ids | `ObjectId` everywhere except `City._id` (slug string) and `WebhookEvent._id` (gateway event id). |
| Money | Whole rupees as `Number`. Converted to paise only inside the Razorpay adapter. |
| City | A string slug referencing `City._id`, stored on every city-scoped document. |
| Collection names | Mongoose defaults: lowercase plural of the model name (`walletentries`, `paymentintents`, ...). |
| Deletes | Nothing user-facing is hard-deleted. Listings go to `removed`; orders, ledgers and messages are kept. Only `Otp` and `WebhookEvent` expire via TTL. |

## 3. Collections

### `cities` (`City`)
| Field | Type | Notes |
|---|---|---|
| `_id` | String | Slug, `^[a-z][a-z-]*$`, e.g. `bengaluru`, `delhi` |
| `name`, `state` | String | Required |
| `areas` | [String] | Starting list for area filters |
| `pincodePrefixes` | [String] | First 3 pincode digits; a listing whose pincode prefix is not here is rejected (`pincode_city`). Empty list = no check |
| `active` | Boolean, indexed | Hidden from users until `true` |

20 cities are defined in `seed/cities.ts`. `npm run seed` upserts them all with `active: true`.

### `users` (`User`)
| Field | Type | Notes |
|---|---|---|
| `phone` | String, **unique** | `91XXXXXXXXXX` (no `+`). The login identity |
| `name` | String ≤ 60 | Empty until the user sets it |
| `city` | String, indexed | Current city |
| `area`, `address` | String | `address` ≤ 300, default delivery address |
| `roles` | [`user`\|`ops`\|`admin`] | Default `['user']` |
| `opsCities` | [String] | Cities an ops user may act in |
| `kyc` | Object | `status` (`none`/`pending`/`verified`/`rejected`), `provider`, `ref`, `verifiedAt`, `name` (name on ID), `docLast4`, `reason`. **Never the full Aadhaar number** |
| `payout` | Object | `method` (`upi`/`bank`), `masked` (e.g. `ra••@okicici`), `ref` (RazorpayX fund account id), `provider`. Full account numbers are not stored |
| `rating`, `ratingCount`, `salesCount`, `replyMins` | Number | Denormalised seller stats. `rating` and `ratingCount` update atomically with each review. `replyMins` is set by seed data only; nothing computes it yet |
| `ledgerVersion` | Number, `select: false` | Concurrency token, see §5 |

### `otps` (`Otp`)
`phone` (indexed), `codeHash` (SHA-256 of `phone:code:JWT_SECRET`), `attempts`, `expiresAt` (**TTL index, `expires: 0`**: MongoDB deletes the document at that time), `createdAt`. All codes for a phone are deleted on successful verification.

### `listings` (`Listing`)
| Field | Type | Notes |
|---|---|---|
| `sellerId` | ObjectId → User | |
| `city`, `area`, `pincode` | String | `pincode` is 6 digits |
| `title` ≤ 100, `description` ≤ 2000 | String | Contacts masked before save |
| `category` | enum | `phones, laptops, gaming, cameras, appliances, furniture, cycles, books, other` |
| `price` | Number ≥ 1 | API enforces 100 to 10,000,000 |
| `condition` | enum | `like_new, good, fair` |
| `details` | Map<String,String> | Category-specific fields, ≤ 15 keys (API) |
| `photos` | [String] | Public URLs under the seller's own `photos/<userId>/` prefix, ≤ 6 (API) |
| `billAvailable`, `sellerCoversFee` | Boolean | |
| `status` | enum | See §4.1 |
| `views` | Number | Incremented on every non-owner view (not deduplicated) |
| `boostedUntil` | Date | Boost active while in the future |
| `extraDeposit`, `depositPaymentRef` | Number, String | Set when the ₹19 deposit was paid |
| `moderation` | `{ by, at, reason }` | Last ops decision |

Indexes:
```
{ city, status, category, createdAt: -1 }   browse by category, newest
{ city, status, price }                      price sorts
{ city, status, boostedUntil: -1 }           boosted-first ranking
{ sellerId, createdAt: -1 }                  My listings, monthly quota count
text { title (weight 5), description (1) }   search
```

### `threads` (`Thread`) and `messages` (`Message`)
Thread: `listingId`, `buyerId`, `sellerId`, `city`, `agreedPrice` (set when an offer is accepted; checkout uses it), `lastMessageAt`.
Indexes: **unique `{ listingId, buyerId }`** (one thread per buyer per listing; `POST /threads` upserts on it), `{ buyerId, lastMessageAt: -1 }`, `{ sellerId, lastMessageAt: -1 }`.

Message (separate collection so a busy thread does not grow one document without bound): `threadId`, `from` (user id string, or `'system'`), `kind` (`text`/`offer`/`system`), `text` ≤ 1000, `offer: { amount, status: pending|accepted|declined|countered }`, `masked`. Index `{ threadId, createdAt }`. `GET /threads/:id` returns at most the first 500 messages.

### `orders` (`Order`)
| Field | Notes |
|---|---|
| `listingId`, `buyerId`, `sellerId`, `city` | |
| `price` | Agreed price (from the thread) or the asking price; never from the client |
| `protectionFee`, `deliveryFee`, `feePaidBySeller` | Snapshot at order time |
| `pointsUsed`, `walletUsed`, `payMethod`, `address` | `payMethod` is `wallet` when nothing went through the gateway |
| `status` | See §4.2 |
| `events[]` | `{ status, at, note, by }` audit trail of every transition; `by` is a user id or `system` |
| `qc[]` | `{ item, pass, note }`. Pre-filled from the category checklist with `pass: true`; replaced by ops at QC |
| `pickupSlot`, `returnReason`, `cancellationFee` | |
| `deliveredAt`, `settleAfter` | `settleAfter = deliveredAt + 3 days`; settlement trigger |
| `reviewed` | Set atomically with review creation |
| `payment` | `{ provider, ref, amount, status: captured|refunded|partially_refunded }`, gateway part only |
| `refunds[]` | `{ amount, to: wallet|source, ref, reason, at, status, failure }`. A gateway refund is written with `ref: 'pending:<uuid>'` inside the transaction and replaced with the real refund id after the call succeeds; `status` comes from webhooks |
| `payout` | `{ amount, to: 'bank', ref, reason, at, status, failure }`. Present once completed; no `ref` means the payout call has not succeeded yet |

Indexes: `{ buyerId, createdAt: -1 }`, `{ sellerId, createdAt: -1 }`, `{ city, status, createdAt: -1 }` (ops pipeline), `{ status, settleAfter }` (settlement sweep), `{ listingId }`.

### `walletentries` (`WalletEntry`) and `pointsentries` (`PointsEntry`)
Append-only ledgers. Wallet: `userId`, `amount` (rupees, negative = spent), `reason`, `orderId?`. Points: `userId`, `points` (negative = spent), `reason`, `expiresAt` (earned entries only), `orderId?`. Index `{ userId, createdAt: -1 }` on both.

### `reviews` (`Review`)
`listingId`, `orderId` (**unique**: one review per order), `buyerId`, `sellerId`, `stars` 1–5, `match` (`yes`/`partly`/`no`), `text` ≤ 1000 (contacts masked), `sellerReply` (no endpoint writes it yet). Index `{ sellerId, createdAt: -1 }`.

### `ngos` (`Ngo`) and `donations` (`Donation`)
Ngo: `name`, `city`, `area`, `accepts` (categories), `verified`. Index `{ city, verified }`. NGOs are created only by seed data today.
Donation: `donorId`, `ngoId`, `city` (copied from the NGO), `title`, `category`, `status` (`listed → assigned → collected → confirmed`). Indexes `{ donorId, createdAt: -1 }`, `{ city, status }`.

### `paymentintents` (`PaymentIntent`)
One gateway checkout. `userId`, `purpose` (`order`/`listing_deposit`), `amount`, `provider`, `gatewayOrderRef` (**unique**), `resultId` (the id the order or listing will get), `input` (the original request, replayed at fulfilment), `status`, `paymentRef`, `refundRef`, `error`, `paidAt`.
Indexes: `{ userId, createdAt: -1 }`, `{ status, paidAt }` (recovery sweep).

### `webhookevents` (`WebhookEvent`)
`_id` = gateway event id, `type`, `at` (**TTL 30 days**). Inserting a duplicate id means "already processed"; the id is deleted again if handling throws, so the gateway's retry is processed.

## 4. State machines

### 4.1 Listing status
```
pending_review ──approve──► live ──order placed──► reserved ──order completed──► sold
      │                      │  ▲                     │
      │ reject               │  └─ QC failed, return refunded, order cancelled
      ▼                      ▼
   removed ◄──── seller removes (pending_review or live only) / ops rejects a live listing
```

### 4.2 Order status
Defined by `ORDER_TRANSITIONS` in `shared/src/orderFlow.ts` (the single source):

| From | To | Allowed actors |
|---|---|---|
| placed | pickup_scheduled | seller, ops |
| placed | cancelled | buyer, ops |
| pickup_scheduled | pickup_scheduled (reschedule) | seller, ops |
| pickup_scheduled | picked_up | ops |
| pickup_scheduled | cancelled | buyer, ops |
| picked_up | qc_passed / qc_failed | ops |
| picked_up, qc_passed, out_for_delivery | cancelled (with fee) | buyer, ops |
| qc_passed | out_for_delivery | ops |
| out_for_delivery | delivered | ops |
| delivered | completed | buyer, system |
| delivered | return_requested | buyer (only while `settleAfter` is in the future) |
| return_requested | return_picked_up | ops |
| return_picked_up | refunded | ops |
| return_picked_up | completed (return rejected) | ops |

Terminal: `qc_failed`, `refunded`, `completed`, `cancelled`. "Ops" means ops for the order's city, or admin.

### 4.3 PaymentIntent status
`created → paid → fulfilled`, or `paid → refunded` when the order/listing cannot be created. Only the caller that atomically moves `created → paid` fulfils it.

### 4.4 KYC status
`none → pending → verified | rejected`; `rejected` can start again. The mock goes straight to `verified`.

## 5. Invariants and how they are enforced

| Invariant | Mechanism |
|---|---|
| Wallet and points balances equal the sum of their entries | Append-only ledgers; balance is computed (`services/ledger.ts`), never stored |
| A balance cannot be spent twice concurrently | Each ledger write increments `User.ledgerVersion` in the same transaction, forcing a write conflict and retry |
| Expired points do not count | `pointsBalance` sums spends plus earned entries with `expiresAt` null or in the future |
| An item cannot be sold twice | Conditional update `{ status: 'live' } → 'reserved'` inside the order transaction |
| A payment creates at most one order/listing | Pre-assigned `resultId` + unique `_id`; atomic `created → paid` claim |
| One review per order | Unique index on `Review.orderId` + conditional `reviewed: false → true` |
| One chat per buyer per listing | Unique index `{ listingId, buyerId }` |
| A webhook is processed once | `WebhookEvent` primary key on the gateway event id |
| Settlement runs once | `completeOrder` loads `{ status: 'delivered', settleAfter <= now }` inside the transaction; BullMQ `jobId` per order |

## 6. Seeding, indexes and migrations

- `npm run seed` (from `backend/`): runs `syncIndexes()` for every model, then upserts the 20 cities. Safe on any database.
- `npm run seed -- --demo`: additionally **deletes all users, listings, threads, messages, orders, ledgers, reviews, NGOs, donations and OTPs**, then loads 13 demo users, 55 listings, 3 NGOs and some wallet/points. Refuses to run when `NODE_ENV=production`. It does not clear `paymentintents` or `webhookevents`.
- Indexes are declared in the schemas. `syncIndexes()` (seed and tests) creates missing ones and **drops indexes not declared in the schema**. Mongoose's `autoIndex` (on by default, not disabled in this codebase) also creates missing indexes when the API starts; it never drops any.
- There is no migration framework. A schema change that needs a data backfill must ship as a one-off script under `backend/src/seed/` or a new `backend/src/migrations/` folder, idempotent and runnable twice.

## 7. Operational notes

- **Backups:** none configured. Before any real users, use a managed replica set (e.g. MongoDB Atlas, region Mumbai `ap-south-1` for data locality) with continuous backup.
- **Reset local data:** `docker compose down -v` deletes the `bidmart-mongo-data` volume. Then `docker compose up -d` and seed again.
- **Growth hot spots:** `messages`, `orders.events`, ledger collections. Ledger balances are aggregations per request; add a cached balance (updated in the same transaction) if `GET /me` becomes slow.
- **Sharding:** if ever needed, `city` (compound with `_id`) is the intended shard key for city-scoped collections.
