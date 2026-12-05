# BidMart: Integrations and Security

What outside services BidMart uses, how each is wired, what is needed to switch it on, which security controls exist in code today, and the known gaps ranked by risk.

## 1. Integrations overview

Every outside service sits behind an interface in `backend/src/providers/types.ts`, is chosen once at startup by env (`providers/index.ts`), and has a mock that is the default. Calling code never imports an adapter directly.

| Service | Env switch | Adapter | Status | Accounts NIK must create |
|---|---|---|---|---|
| Payments (Checkout, refunds) | `PAYMENTS_PROVIDER=razorpay` | `providers/razorpay.ts` | Built, unit-tested against stubbed HTTP; never run against a live account | Razorpay (KYC'd business account) |
| Seller payouts | same + `RAZORPAYX_ACCOUNT_NUMBER` | `RazorpayGateway.payout` | Built, same as above | RazorpayX current account |
| SMS OTP | `SMS_PROVIDER=msg91` | `providers/msg91.ts` | Built, same | MSG91 + DLT registration (entity, header, OTP template) |
| KYC (Aadhaar via DigiLocker) | `KYC_PROVIDER=cashfree` | `providers/cashfree.ts` | Built, same | Cashfree Secure ID |
| Photo storage | `STORAGE_PROVIDER=s3` | `providers/s3.ts` | Built, same | AWS S3, Cloudflare R2 or DigitalOcean Spaces bucket + public/CDN URL |

Startup validation (`config/env.ts`) refuses to boot if a chosen provider is missing a key, and in production refuses mock payments/SMS/KYC and `rzp_test_` keys unless `ALLOW_MOCK_PROVIDERS=true` (meant for a staging server that must not charge anyone).

All real adapters use `providers/http.ts`: JSON over `fetch` with a 15 s timeout (10 s for MSG91); non-2xx replies throw `ProviderError` carrying the provider's own error message.

## 2. Integration details

### 2.1 Razorpay (payments)
- **Checkout:** `createOrder` opens a Razorpay order in paise with `receipt` = `ord_<orderId>` or `dep_<listingId>`. Only public fields (key id, order id, amount, prefill) go to the browser. The web app loads `https://checkout.razorpay.com/v1/checkout.js` on demand (`frontend/src/lib/gateway.ts`). Card and UPI data never reach BidMart's servers, which keeps them out of card-data handling.
- **Verification:** `HMAC_SHA256(key_secret, order_id|payment_id)` compared in constant time, then the payment is fetched and its `order_id`, amount and currency checked. An `authorized` payment is captured (for accounts on manual capture).
- **Webhooks:** `POST /webhooks/payments`, HMAC of the raw body with `RAZORPAY_WEBHOOK_SECRET` in `x-razorpay-signature`; deduplicated on `x-razorpay-event-id`. Subscribe to: `payment.captured`, `payment.failed`, `refund.processed`, `refund.failed`, `payout.processed`, `payout.reversed`, `payout.failed`.
- **Refunds:** `POST /payments/:id/refund`, speed `normal`, partial amounts supported.
- **Payouts (RazorpayX):** on `PUT /me/payout-account` a contact and fund account (VPA or bank) are created; only the fund account id and a masked form are stored. Payouts use mode UPI or IMPS, `queue_if_low_balance: true`, and `X-Payout-Idempotency: payout-<orderId>` so a retry cannot pay twice.
- **Go-live:** live keys; webhook configured with the secret; RazorpayX account funded; test a ₹1 order end to end, a refund, and a payout in test mode first (`success@razorpay` UPI, Razorpay test cards). For webhooks on localhost, expose the API with a tunnel (ngrok, cloudflared).

### 2.2 MSG91 (SMS OTP)
- BidMart generates and hashes the code itself; MSG91's Flow API only delivers it (`POST https://control.msg91.com/api/v5/flow`, `authkey` header). Rate limits and verification stay in BidMart.
- Indian regulation (TRAI): transactional SMS needs a DLT-registered entity, sender header and template. Template example: `##otp## is your BidMart login code. It expires in 5 minutes. Do not share it.` Set `MSG91_OTP_TEMPLATE_ID`; the variable name defaults to `otp` (`MSG91_OTP_VAR`).

### 2.3 Cashfree Secure ID (KYC)
- `POST /verification/digilocker` with `document_requested: ['AADHAAR']` returns a consent URL; the seller signs in to DigiLocker and is redirected to `WEB_URL/sell?kyc=return` (must be https in production). The web app then calls `POST /me/kyc/refresh`, which polls the status and, when authenticated, fetches the Aadhaar document.
- **Stored:** only the name on the ID and the last 4 digits (`kyc.name`, `kyc.docLast4`), plus status and verification id. The full Aadhaar number, address, photo and XML are never stored. This is deliberate: the Aadhaar Act and UIDAI rules restrict storing Aadhaar numbers to entities with specific authorisation.
- Sandbox: `CASHFREE_ENV=sandbox` (default).

### 2.4 S3-compatible storage
- Keys `photos/<userId>/<24 hex>.<ext>`, `Cache-Control: public, max-age=31536000, immutable`, `IfNoneMatch: '*'` so an object is never overwritten. `S3_ENDPOINT` + path-style addressing for R2/Spaces/MinIO; credentials from env or the default AWS chain.
- `S3_PUBLIC_URL` is the CDN or public bucket URL; listing photo URLs are checked to start with `<S3_PUBLIC_URL>/photos/<sellerId>/`.

### 2.5 Not integrated (planned or open)
Push/WhatsApp/email notifications, logistics partner APIs for pickup and delivery (ops is manual today), PAN verification, error tracking (e.g. Sentry), analytics.

## 3. Authentication

| Control | Implementation |
|---|---|
| Identity | Indian mobile number, normalised to `91XXXXXXXXXX` (`lib/phone.ts`) |
| OTP | 6 digits from `crypto.randomInt`; stored as `sha256(phone:code:JWT_SECRET)`; compared with `timingSafeEqual`; 5-minute TTL index |
| OTP abuse limits | 30 s between sends; 5 sends per phone per hour; 5 wrong attempts lock the code; 20 requests per IP per 15 min (`express-rate-limit`) |
| Demo code | `DEMO_OTP` is rejected at startup in production and with any real SMS provider |
| Session | JWT (HS256 by `jsonwebtoken` default), `sub` = user id only, TTL `JWT_TTL` (7 days). No roles in the token |
| Authorisation freshness | User is reloaded from MongoDB on every request and socket handshake, so role/city changes apply at once |
| Roles | `user`, `ops` (scoped by `opsCities`), `admin`. Helpers `requireRole`, `canOperateIn`, `opsCityFilter` |
| Web storage | Token in `localStorage` (`bidmart.token`); a 401 signs the user out client-side |

## 4. Other security controls in code

| Area | Control |
|---|---|
| Input validation | zod schemas on every body and query; Mongoose schema validation; `strictQuery` on; ObjectIds checked by regex before use |
| HTTP hardening | `helmet()` defaults; `x-powered-by` off; JSON body limit 100 KB; `trust proxy = 1` |
| CORS | Allow-list from `CORS_ORIGINS` for REST and Socket.IO |
| Object-level access | Orders, threads and payment intents are loaded only for their parties (or ops of the city); others get 404. Unapproved listings visible only to the seller and city ops |
| Data minimisation in responses | `publicUser()` omits phone, address, KYC and payout; `selfUser()` returns only masked payout data |
| Money integrity | Server-side pricing, transactions, ledger locking, idempotent payments, webhooks and payouts (see [ARCHITECTURE §3.3](ARCHITECTURE.md#33-money-transactions-and-post-commit-effects)) |
| Uploads | Auth required; type detected from magic bytes (JPEG/PNG/WebP only); 5 MB cap; random keys under the uploader's prefix; listings accept only the seller's own URLs; local storage refuses path traversal and overwrites; 120 uploads per user per hour |
| Contact leakage | `maskContacts()` on listings, chat, return reasons and reviews |
| Logging | pino redacts `req.headers.authorization`, `phone`, `*.phone`, `code`, `*.code`. Stack traces are returned only outside production |
| Open redirect | Login `?next=` accepts same-site paths only (`safeNext` in `Login.tsx`) |
| Secrets | Only in `.env` (gitignored) or the host's env; `.env.example` holds placeholders |

## 5. Known gaps, ranked

| # | Risk | Gap | Recommended fix |
|---|---|---|---|
| 1 | High | **JWT in `localStorage`**: any XSS steals a 7-day token, and logout does not revoke it | Short-lived access token + httpOnly, `SameSite` refresh cookie with server-side revocation; add a `tokenVersion` on `User` checked in `userFromToken` so "log out everywhere" and role revocation are possible |
| 2 | High | **No CSP or security headers on the web app** (static host serves only `_redirects`) | Add a `_headers` file: strict CSP (self, `checkout.razorpay.com`, API origin, image CDN), `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy` |
| 3 | High | **No alerting**: failed refunds, failed/reversed payouts and stuck payment intents are only logged | Error tracking (Sentry) + an ops view of `refunds.status = failed`, `payout.status != processed`, intents in `paid` |
| 4 | Medium | Payout retried every 15 min forever when the seller has no payout account or RazorpayX is not configured | Require a payout account before pickup, cap retries and flag to ops |
| 5 | Medium | Rate limits are in memory per instance; behind a different proxy setup `trust proxy = 1` gives wrong IPs | Redis store for `express-rate-limit`; set `trust proxy` to the real hop count |
| 6 | Medium | Uploaded images are stored as sent. The web app strips EXIF/GPS, but a direct API caller can upload a photo with GPS location, which is then public | Re-encode server-side (e.g. `sharp`) or strip metadata before storing |
| 7 | Medium | No audit log for admin actions (role grants, city edits). Order events and listing `moderation` record who did what; roles and cities do not | Append-only `AuditEvent` collection for admin endpoints |
| 8 | Medium | No account deletion or data export (DPDP Act 2023 rights) | See §7 |
| 9 | Low | Contact masking is regex-based; spelled-out numbers ("nine eight seven...") or images get through | Accept as a deterrent; add reporting (planned) and ops review |
| 10 | Low | `PATCH /admin/users/:id/roles` accepts any `opsCities` strings | Validate against `cities` |
| 11 | Low | `cors({ credentials: true })` is unnecessary with bearer tokens | Drop `credentials` unless cookies are introduced (see #1) |
| 12 | Low | Orphaned uploads (photos never attached to a listing) are never deleted | Periodic cleanup of unreferenced keys older than N days |
| 13 | Process | No CI, no dependency or secret scanning | GitHub Actions: `npm ci`, typecheck, lint, backend tests with a MongoDB service container, `npm audit`, secret scanning |

## 6. Webhook and callback security summary

| Inbound call | Authenticated by | Replay / duplicate protection |
|---|---|---|
| `POST /webhooks/payments` | HMAC-SHA256 of raw body with webhook secret | `WebhookEvent` id (30-day TTL); handlers idempotent |
| `POST /payments/:id/confirm` | User JWT + Razorpay signature + server-side fetch of the payment | Atomic `created → paid` claim; pre-assigned `resultId` |
| DigiLocker return to `/sell?kyc=return` | Not trusted at all: the API asks Cashfree for the result by the stored verification id | |

## 7. Personal data

India's Digital Personal Data Protection Act, 2023 applies. Personal data BidMart holds:

| Data | Where | Notes |
|---|---|---|
| Phone number | `users.phone` | Login identity; never returned to other users |
| Name, city, area, address | `users`, `orders.address` | Address copied onto each order for the delivery record |
| KYC name and last 4 Aadhaar digits | `users.kyc` | Minimum needed to show "Verified seller" |
| Masked payout account + gateway reference | `users.payout` | Full details held by Razorpay |
| Chat messages, reviews | `messages`, `reviews` | Contacts masked |
| Photos | Storage bucket | Public URLs |

Before launch: privacy notice and consent text at sign-up, a grievance contact, account deletion (anonymise the user, keep orders and ledgers for financial record-keeping), data export, a retention policy for OTP/chat/KYC references, and hosting in India (Mumbai region) to keep data local.

## 8. Production checklist

- [ ] `NODE_ENV=production`, `JWT_SECRET` ≥ 32 random chars, no `DEMO_OTP`.
- [ ] Real providers with live keys; `ALLOW_MOCK_PROVIDERS` unset (true only on staging).
- [ ] Razorpay webhook configured with all seven events and its secret; RazorpayX account funded.
- [ ] MSG91 DLT template approved and tested on a real phone.
- [ ] Cashfree production credentials; `WEB_URL` is the https web origin.
- [ ] `STORAGE_PROVIDER=s3` with a CDN URL.
- [ ] MongoDB replica set with backups, in India; Redis set (`REDIS_URL`).
- [ ] `CORS_ORIGINS` = production web origin only; HTTPS everywhere; `trust proxy` matches the hosting.
- [ ] Only the launch-wave cities `active` (do not run the current seed blindly).
- [ ] Web app `_headers` with CSP (gap #2).
- [ ] Error tracking and alerts for failed refunds/payouts (gap #3).
- [ ] Privacy notice, terms, grievance officer (§7).
- [ ] Single API instance, or the fixes in [ARCHITECTURE §6](ARCHITECTURE.md#6-scaling-limits-read-before-running-more-than-one-api-instance) applied.
