# BidMart: Architecture

How the system is put together, why, and where its limits are. For field-level detail see [DATABASE](DATABASE.md); for endpoints see [API](API.md).

## 1. System at a glance

```
            Browser (React SPA, frontend/)
              │  HTTPS: /api/*  (Vite proxy in dev, VITE_API_URL in prod)
              │  WebSocket: Socket.IO, same base URL
              ▼
   ┌──────────────────────────── backend/ (one Node process) ────────────────────────────┐
   │ Express 5 app (app.ts)                    Socket.IO (realtime/socket.ts)           │
   │   helmet, cors, /webhooks (raw body), json(100kb), pino-http                        │
   │   routers in modules/*  ──►  services/ledger.ts  ──►  models/* (Mongoose)            │
   │                         └─►  providers/* (payments, sms, kyc, storage)              │
   │ Settlement worker (jobs/settlement.ts): BullMQ worker + 15-min sweep                 │
   └───────────┬────────────────────────────┬─────────────────────────────┬─────────────┘
               ▼                            ▼                             ▼
   MongoDB 7 replica set (rs0)        Redis 7 (optional)           Razorpay / RazorpayX, MSG91,
   db "bidmart"; transactions         BullMQ queue "settlement"    Cashfree Secure ID, S3/R2
```

Locally, MongoDB and Redis run in Docker (`docker-compose.yml`: containers `bidmart-mongo`, `bidmart-redis`). The API runs on port **4100** on NIK's machine (port 4000, the code default, is taken there) and the web app on **5173**.

## 2. Repository layout

One git repository, npm workspaces, three packages. Frontend and backend are deliberately separate apps (NIK's decision): separate `package.json`, scripts, `.env` and deploy. The only code they share is `shared/`.

```
package.json          workspaces: shared, backend, frontend; root shortcut scripts
docker-compose.yml    local MongoDB (rs0) + Redis
shared/               @bidmart/shared: TypeScript source, no build step
  src/rules.ts        RULES (fees, caps, points), protectionFee, cancellationFee, maxPointsForFee, maskContacts
  src/orderFlow.ts    ORDER_TRANSITIONS (who may move an order where), canTransition, AFTER_PICKUP
  src/qc.ts           QC_CHECKLIST per category
  src/types.ts        domain types used by the web app (Listing, Order, Thread, ...)
backend/              @bidmart/api
  src/index.ts        boot: connect Mongo, HTTP server, sockets, jobs, graceful shutdown
  src/app.ts          createApp(): middleware order and router mounting (tests import this)
  src/config/env.ts   zod-validated env; refuses unsafe production config at startup
  src/db/             connectDb, withTxn
  src/models/         Mongoose schemas and indexes (one file per aggregate)
  src/middleware/     auth (JWT, roles, city scope), validate (zod), error (JSON error shape)
  src/modules/        one router per area; business logic lives here, next to its routes
  src/services/       ledger.ts: wallet and points
  src/providers/      interfaces (types.ts), mocks, real adapters, selection by env (index.ts)
  src/jobs/           settlement.ts
  src/realtime/       socket.ts
  src/seed/           cities.ts (20 launch cities), seed.ts, demoListings.ts
  test/               vitest + supertest integration tests against a real MongoDB
frontend/             @bidmart/web
  src/lib/api.ts      typed API client, the only place that calls fetch
  src/lib/gateway.ts  Razorpay / mock checkout orchestration
  src/store/AppStore.tsx  session, city, socket; nothing else is global
  src/pages/          one component per route; each loads its own data with useResource
  src/components/     Layout, ListingCard, OrderTimeline, ui primitives
  src/i18n.ts         English + partial Hindi
  src/data/mock.ts    leftover from the localStorage prototype; not imported anywhere
```

`shared` exports TypeScript source (`"exports": "./src/*.ts"`). Vite compiles it for the web app; `tsup` bundles it into the API build (`noExternal: ['@bidmart/shared']`); `tsx` runs it directly in development.

## 3. Backend design

### 3.1 Request lifecycle

Order in `createApp()` matters:

1. `helmet()`, `cors({ origin: CORS_ORIGINS })`, `trust proxy = 1`.
2. `/webhooks` router, **before** the JSON parser, because the Razorpay signature covers the raw bytes.
3. `express.json({ limit: '100kb' })`, then `pino-http` (not in tests).
4. `/health`, then the feature routers.
5. `/uploads` static files when storage is local disk.
6. `notFoundHandler`, `errorHandler`.

Express 5 forwards rejected promises to the error handler, so route handlers are plain `async` functions with no `try/catch`. Handlers `throw` `HttpError` helpers (`badRequest`, `conflict`, `notFound`, ...) from `lib/errors.ts`; `ZodError`, Mongoose `CastError`/`ValidationError` and body-parser errors are mapped centrally. Every error response is `{ message, code, details? }`.

Validation: `body(schema)` replaces `req.body` with the parsed value; `query(schema)` writes the parsed query to `res.locals.query` (Express 5 makes `req.query` read-only).

Auth: `requireAuth` verifies the JWT and **loads the user from MongoDB on every request**, so role or city changes take effect immediately rather than after the 7-day token expires. `optionalAuth` does the same but lets anonymous requests through.

### 3.2 Modules

| Module | Owns |
|---|---|
| `auth.ts` | OTP request and verify, account creation |
| `cities.ts` | City list, admin upsert, `assertActiveCity` |
| `listings.ts` | Browse/search ranking, create (`quoteListing` + `commitListing`), boost, remove, `myListings` |
| `threads.ts` | Threads, messages, offers, `systemMessage` used by orders |
| `orders.ts` | `quoteOrder` + `commitOrder`, every status transition, refunds, `completeOrder`, `payoutSeller`, reviews |
| `payments.ts` | Gateway checkout (`PaymentIntent`), confirm, webhooks, `recoverPaidIntents` |
| `me.ts` | Profile, KYC start/refresh, payout account, my wallet/points/listings/orders/threads/donations |
| `users.ts` | Public profile and reviews |
| `uploads.ts` | Photo upload, image sniffing, per-user key prefix |
| `donations.ts` | NGOs, donations, ops advance |
| `admin.ts` | Ops console queries, moderation, role grants; mounts admin cities and donations |

Logic lives in the module next to its routes; there is no separate service layer except `ledger.ts`. Cross-module calls are explicit exports (`commitOrder`, `systemMessage`, `orderView`, ...). The settlement job imports `orders.ts` and `payments.ts` lazily to break an import cycle.

### 3.3 Money: transactions and post-commit effects

This is the most important pattern in the codebase.

- Every write that moves money or changes order status runs inside `withTxn()` (`db/txn.ts`), a MongoDB transaction via `session.withTransaction`. Wallet entries, points, order status and listing status commit together or not at all.
- `withTransaction` **may run the callback more than once** on a transient write conflict. So the callback must be free of outside side effects. Gateway calls, socket emits and job scheduling are collected as `Effect` closures and run by `runEffects()` only after commit (`orders.ts`). A failed effect is logged, not thrown: the database is already correct, and the sweep retries refunds and payouts.
- Ledger race safety: every ledger write first increments `User.ledgerVersion` inside the transaction. Two concurrent spends for the same user therefore write the same document; MongoDB aborts one with a write conflict and `withTransaction` retries it against the new balance. Covered by the test "never spends the same wallet balance twice".
- Double-sell safety: `commitOrder` reserves the listing with a conditional update `{ _id, status: 'live' } → reserved`. The loser of a race gets `409 not_live` and its gateway payment is refunded.
- Idempotency by pre-assigned ids: an order or deposit-backed listing gets its `_id` before payment (`PaymentIntent.resultId`). Creating it twice fails on the duplicate key (`11000`), which `fulfil()` treats as success.

### 3.4 Payment flow (real gateway)

```
Browser                         API                                   Razorpay
  │ POST /payments/checkout ────►│ quoteOrder / quoteListing           │
  │                              │ createOrder(amount) ───────────────►│
  │                              │ PaymentIntent{created, resultId}    │
  │◄──── { id, amount, checkout }│                                      │
  │ Razorpay Checkout (UPI/card) ─────────────────────────────────────►│
  │◄──────────────────────── { order_id, payment_id, signature } ───────│
  │ POST /payments/:id/confirm ─►│ verify HMAC, fetch payment, capture │
  │                              │ settleIntent: created→paid (atomic) │
  │                              │ fulfil: commitOrder(resultId)       │
  │◄──── { status: fulfilled, resultId }                                │
  │                              │◄── POST /webhooks/payments (payment.captured, refund.*, payout.*)
```

- Whoever moves the intent from `created` to `paid` (browser confirm, webhook or the recovery sweep) does the work; the others see it done.
- If the order cannot be created after payment (item sold meanwhile, total changed), `fulfil()` refunds in full and marks the intent `refunded`.
- An intent stuck in `paid` for more than 5 minutes (crash mid-way, refund call failed) is retried by `recoverPaidIntents()` from the settlement sweep.
- The mock gateway implements the same two-step checkout (signature `mock:<orderRef>|<paymentRef>`) and also a server-side `charge()`, which is what lets `POST /orders` and `POST /listings` charge directly in development and tests.

### 3.5 Background work

`jobs/settlement.ts`:

- With `REDIS_URL`: when an order is delivered, a BullMQ delayed job `settle-<orderId>` fires at `settleAfter` (the job id makes scheduling idempotent). A repeatable `sweep` job also runs every 15 minutes.
- Without Redis: an in-process `setInterval` runs the sweep every 15 minutes. Settlement then happens up to 15 minutes after the window ends.
- The sweep: completes due `delivered` orders, retries payouts that have no `payout.ref`, and runs `recoverPaidIntents()`.
- `completeOrder(..., 'system')` re-checks `settleAfter <= now` and `status = delivered` inside the transaction, so an early or duplicate job is a no-op.

### 3.6 Realtime

`realtime/socket.ts`. The handshake carries `auth: { token }` (same JWT). Each socket joins `user:<id>`. A client emits `thread:join` with a thread id; the server joins it to `thread:<id>` only if the user is the buyer or seller, and acks `true`/`false`.

Server events: `message` (to `thread:<id>`), `thread:updated` and `order:updated` (to `user:<id>`). **REST is the source of truth**: sockets only announce what REST already committed, and the web app refetches on reconnect (`useOnReconnect`). A lost event costs a stale screen, never wrong data.

### 3.7 Providers

Each outside service is an interface in `providers/types.ts` with a mock and a real adapter, chosen once at startup in `providers/index.ts`:

| Interface | Mock | Real |
|---|---|---|
| `PaymentGateway` | `MockPaymentGateway` | `RazorpayGateway` (Checkout, refunds, RazorpayX payouts) |
| `SmsSender` | `MockSmsSender` (logs the code in development) | `Msg91SmsSender` |
| `KycProvider` | `MockKycProvider` (verifies instantly) | `CashfreeKycProvider` (DigiLocker) |
| `FileStorage` | `LocalDiskStorage` (default) | `S3Storage` (S3, R2, Spaces, MinIO) |

Calling code depends only on the interface. Tests swap fakes in with `setProviders()`. Details and go-live steps: [INTEGRATIONS_AND_SECURITY](INTEGRATIONS_AND_SECURITY.md).

### 3.8 Multi-city

- `City` documents use the slug as `_id` (`bengaluru`, `delhi`, ...). Every listing, thread, order, NGO and donation stores `city`.
- Browse and ops queries always filter by city, and the hot indexes lead with `city`. That also makes `city` the natural shard key if one replica set is outgrown.
- Ops access is `roles: ['ops']` plus `opsCities`; `canOperateIn()` and `opsCityFilter()` in `middleware/auth.ts` enforce it on every ops query and action. Admin bypasses the filter.
- Adding a city is data, not a deploy: `PUT /admin/cities/:id`.

## 4. Frontend design

- React 19, React Router 7, Tailwind CSS 4, Vite, i18next. Public pages (Home, Browse, ItemDetail, Login) load eagerly; signed-in pages are `lazy()` routes behind `RequireLogin`.
- **Data:** each page loads its own data through `useResource(loader, deps)` (`lib/useResource.ts`), which ignores stale responses and offers `reload()` for refetch after actions and socket events. There is no global cache (no React Query/Redux).
- **Global state** (`store/AppStore.tsx`) holds only the session (`me`), the city list and selected city, the socket, and the unread-chat dot.
- **API access** goes only through `lib/api.ts`. Base URL is `VITE_API_URL`, else `/api`, which Vite proxies to `API_PROXY_TARGET` (`frontend/.env`, `http://localhost:4100` on NIK's machine). A 401 with a token signs the user out.
- **Token storage:** `localStorage` key `bidmart.token`; selected city in `bidmart.city`.
- **Business numbers** shown in the UI (fee preview, points cap) come from `shared` via `lib/rules.ts`; the API recomputes them.
- **Photos** are resized and re-encoded to JPEG in the browser (`lib/photos.ts`) before upload, which also strips EXIF/GPS.
- **Deploy:** static `dist/`; `public/_redirects` gives SPA fallback on Cloudflare Pages or Netlify.

## 5. Key decisions

| Decision | Why | Cost |
|---|---|---|
| MongoDB only (confirmed by NIK, 2026-12-02) | Matches the original plan and NIK's MERN skills; documents fit listings with free-form `details` | Needs a replica set even locally (transactions); relational reports need aggregation pipelines |
| Transactions for every money move | Correctness of refunds, payouts and ledgers | Slightly slower writes; side effects must be deferred (§3.3) |
| Append-only ledgers, balance = sum | History and balance cannot disagree | Balance is an aggregation per read; fine at current scale, cache later if needed |
| Business rules in `shared` | API and UI cannot drift on fees and caps | `shared` must stay dependency-free and browser-safe |
| Load user on every request | Role and city changes apply immediately | One indexed read per request |
| Providers behind interfaces, mocks by default | Local dev and tests need no accounts | Mock behaviour must stay faithful to the real flow |
| Separate frontend and backend apps | NIK's preference; independent deploys | Contract kept in sync by hand in `frontend/src/lib/api.ts` |

## 6. Scaling limits (read before running more than one API instance)

The API is correct on a **single instance**. Before scaling out horizontally:

| Component | Problem with 2+ instances | Fix |
|---|---|---|
| Socket.IO | Emits reach only clients connected to the same instance | Add `@socket.io/redis-adapter`; sticky sessions on the load balancer if polling transport stays enabled |
| `express-rate-limit` | In-memory counters per instance; limits multiply by instance count | Use a Redis store (`rate-limit-redis`) |
| Local disk photos | Files exist on one machine only | `STORAGE_PROVIDER=s3` |
| Settlement without Redis | Every instance runs its own sweep (safe because idempotent, but wasteful) | Set `REDIS_URL` in every deployed environment |
| `trust proxy = 1` | Wrong client IP if there is more or less than one proxy hop | Set to the real hop count of the hosting setup |
