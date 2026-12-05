# BidMart: Product Requirements

| | |
|---|---|
| Status | Living document. Describes what is built on branch `feature` (commit `f27d8d6`, 2026-12-03) and what is planned. |
| Owner | NIK |
| Source of truth for numbers | `shared/src/rules.ts`. If this document and that file disagree, the code wins and this document is wrong. |
| Related | [ARCHITECTURE](ARCHITECTURE.md) · [DATABASE](DATABASE.md) · [API](API.md) · [Launch research](https://claude.ai/artifact/AYxN9FZyyJL3ZHkDjQok32) |

Legend used in every table: **Built** = in code and covered by tests or a working UI. **Built (mock)** = real adapter exists but runs on a mock until accounts are set up. **Partial** = some of it exists; the gap is stated. **Planned** = not in the code.

---

## 1. Problem and positioning

Buying used goods in Indian cities from classifieds means meeting strangers, paying before seeing the item and having no recourse if it is not as described. Sellers waste time on no-shows and lowball haggling.

BidMart is a **managed consumer-to-consumer marketplace** for pre-owned goods. It never holds stock. For every order BidMart:

1. holds the buyer's money,
2. picks the item up from the seller,
3. quality-checks it against the listing with a category checklist,
4. delivers it to the buyer,
5. gives the buyer a 3-day guarantee, and only then pays the seller.

Sellers list for free and receive the full agreed price. BidMart earns from a buyer protection fee and a flat delivery fee.

"Bidding" in BidMart means **offers and counter-offers in chat**. There are no timed auctions, and none are planned.

## 2. Users and roles

| Role | Who | How they get it | What they can do |
|---|---|---|---|
| Visitor | Anyone | No login | Browse a city, open live listings, read seller profiles and reviews |
| User (buyer) | Anyone with an Indian mobile number | Phone OTP; account created on first login | Chat, make offers, buy, confirm or return, review, donate, earn and spend points |
| User (seller) | Same account, after ID verification | `kyc.status = verified` (Aadhaar via DigiLocker) | List items, answer offers, schedule pickup, boost listings, receive payouts |
| Ops | BidMart operations staff | `roles` contains `ops` and `opsCities` lists their cities (set by an admin) | Review listings, run pickup, QC, delivery and returns, advance donations, **only in their cities** |
| Admin | BidMart staff | `roles` contains `admin` | Everything ops can do, in every city; create or edit cities; grant roles |

There is no separate seller account: one user can buy and sell.

## 3. Business model and rules

All numbers live in `shared/src/rules.ts` (`RULES`) and are used by both the API and the web app.

| Rule | Value | Notes |
|---|---|---|
| Seller commission | 0% | Seller is paid the agreed price |
| Buyer protection fee | 5% of price, min ₹49, max ₹999 | `protectionFee()`. Zero for the buyer if the seller chose "cover the buyer's fee"; then it is deducted from the seller's payout |
| Delivery fee | ₹99 flat | Charged to the buyer on every order |
| Free listings | 3 per IST calendar month | Counted by `createdAt` since IST midnight on the 1st (`lib/time.ts`) |
| Extra-listing deposit | ₹19 from the 4th listing in a month | Refunded to the seller's wallet when that item sells |
| Guarantee window | 3 days after delivery | Buyer can confirm ("All good") or request a return |
| Cancellation | Free before pickup; after pickup 30% of price, min ₹200, max ₹4,000 | `cancellationFee()`. Taken from the card/UPI part of the refund first |
| Price | ₹100 to ₹1,00,00,000, whole rupees | API validation in `listings.ts` |
| Offers | Cannot exceed the asking price | A new offer marks any earlier pending offer in the thread `countered` |

### Points

| Event | Points |
|---|---|
| Completed sale | +50 to buyer and +50 to seller |
| NGO confirms a donation | +100 to donor |
| Seller's first listing approved by ops | +50 (on approval, not submission) |
| Review posted | +20 to buyer |
| 7-day boost | −400 |
| Spending at checkout | 10 points = ₹1, only against the protection fee, at most 50% of it, in steps of 10 |
| Expiry | Earned points expire after 6 months; returned points get a fresh 6 months |

### Wallet

A closed wallet. Money enters only through refunds and returned deposits; it can be spent at checkout. There are **no top-ups and no withdrawals** by design (it avoids prepaid payment instrument regulation).

## 4. Core flows

### 4.1 Sign-in
Phone number → 6-digit OTP (5-minute expiry) → JWT. First login creates the account; the web app then asks for a name and city. Details: [INTEGRATIONS_AND_SECURITY §3](INTEGRATIONS_AND_SECURITY.md#3-authentication).

### 4.2 City
Every listing, thread, order, NGO and donation belongs to one city. A visitor picks a city; a signed-in user's city is stored on their profile. Browse is always scoped to one city. Listings are rejected if the pincode's first three digits are not one of the city's `pincodePrefixes`.

### 4.3 Selling
1. Verify ID once (DigiLocker Aadhaar consent; BidMart keeps only the name and last 4 digits).
2. Upload up to 6 photos (resized to 1600 px JPEG in the browser, ≤ 5 MB each on the API).
3. Fill category-specific detail fields (`frontend/src/lib/categories.ts`), condition, price, area, pincode, optionally "bill available" and "cover the buyer's fee".
4. If it is the 4th+ listing this month, pay the ₹19 deposit through checkout.
5. The listing is `pending_review` until ops approves it (`live`) or rejects it (`removed`).
6. Phone numbers, emails, links and messaging-app handles in the title and description are masked.

### 4.4 Negotiation
Buyer opens a chat on a live listing (one thread per buyer per listing). Either side can send text or an offer; the other side can accept, decline or counter. Accepting sets the thread's `agreedPrice`, which checkout then uses. Contact details in messages are masked and the message is flagged `masked`.

### 4.5 Buying
Checkout shows price (agreed or asking), protection fee, delivery fee, optional points and wallet. The API recomputes every amount; the client's numbers are never trusted. If anything is left to pay by UPI/card/netbanking, the buyer pays in Razorpay Checkout and the order is created when the payment is verified. If wallet and points cover everything, the order is placed directly.

The listing moves to `reserved` the moment an order is created. If two buyers pay for the same item at once, one gets it and the other is refunded in full automatically.

### 4.6 Managed order lifecycle

```
placed ─► pickup_scheduled ─► picked_up ─► qc_passed ─► out_for_delivery ─► delivered ─► completed
  │              │                │   └─► qc_failed (full refund, listing live again)        │
  │              │                │                                                           └─► return_requested ─► return_picked_up ─► refunded
  └──────────────┴────────────────┴── cancelled (buyer or ops; fee after pickup)                                           └─► completed (return rejected)
```

Who may make each move is the table `ORDER_TRANSITIONS` in `shared/src/orderFlow.ts`; the API enforces it.

| Step | Actor | Effect |
|---|---|---|
| Schedule pickup | Seller or ops | Stores the slot |
| Picked up, QC, out for delivery, delivered | Ops of that city | QC failure refunds the buyer in full and relists the item |
| Delivered | Ops | Starts the 3-day guarantee (`settleAfter`) and schedules settlement |
| All good | Buyer | Completes now: seller payout, points, deposit refund |
| Guarantee ends | System | Same as "All good" (BullMQ delayed job, plus a 15-minute sweep) |
| Return | Buyer, inside the window | Ops collects it, then approves (full refund, relist) or rejects (completes, seller paid) |
| Cancel | Buyer or ops, any time before delivery | Full refund before pickup; cancellation fee after pickup |
| Review | Buyer, once, after completion | 1–5 stars, "matched the listing" yes/partly/no, text; updates the seller's rating |

### 4.7 Donations
User picks a verified NGO in their city that accepts the category. Ops moves it `listed → assigned → collected → confirmed`; on `confirmed` the donor gets 100 points.

### 4.8 Ops console (`/ops`)
Listing review queue (oldest first), active order pipeline, donation queue, filtered to the cities the user operates in.

## 5. Feature status

| Area | Feature | Status | Notes |
|---|---|---|---|
| Auth | Phone OTP login, rate limits, lockout | Built | |
| Auth | SMS delivery | Built (mock) | MSG91 adapter; needs a DLT-approved template |
| Cities | 20 launch cities, city picker, pincode check | Built | Add a city with `PUT /admin/cities/:id` (no UI) |
| Listings | Create, photos, details, review queue, remove | Built | |
| Listings | Search (title/description text index), filters, sort, boosted-first ranking | Built | Text search is MongoDB `$text` (English stemming only) |
| Listings | Boost with points | Built | |
| Listings | Report a listing | **Planned** | The button on the item page only changes local state; nothing is sent to the API |
| Chat | Text, offers, counters, contact masking, live updates | Built | |
| Orders | Full managed flow, cancellation, returns, reviews | Built | |
| Orders | Automatic settlement after guarantee | Built | Works with or without Redis |
| Payments | Checkout, verification, webhooks, refunds | Built (mock) | Razorpay adapter |
| Payouts | Seller payouts | Built (mock) | RazorpayX; without `RAZORPAYX_ACCOUNT_NUMBER` payouts fail and are retried, see §7 |
| KYC | Aadhaar via DigiLocker | Built (mock) | Cashfree Secure ID adapter |
| Photos | Storage | Built | Local disk default; S3/R2 adapter ready |
| Wallet, points | Ledgers, expiry, spend at checkout | Built | |
| Donations | NGO list, donate, ops tracker | Built | NGOs exist only through seed data; no NGO onboarding UI or API |
| Reviews | Seller reply | **Planned** | `Review.sellerReply` field exists; no endpoint |
| i18n | English and Hindi | Partial | Hindi covers navigation, home and city strings only |
| Notifications | Order and chat updates | Partial | In-app over Socket.IO only. No SMS, WhatsApp, email or push |
| Admin | City and role management UI | **Planned** | API exists (`PUT /admin/cities/:id`, `PATCH /admin/users/:id/roles`) |
| Verification | PAN for high-value sellers | **Planned** | |
| Quality | Frontend tests, CI | **Planned** | Backend has integration tests; nothing runs them automatically |
| Account | Delete account, export my data | **Planned** | Needed for DPDP Act compliance, see [INTEGRATIONS_AND_SECURITY §7](INTEGRATIONS_AND_SECURITY.md#7-personal-data) |

## 6. Launch plan

Scope (decided by NIK, 2026-12-01): every major Indian city, not a single-state launch. Because each city needs its own pickup and QC operation, cities open in gated waves (proposal in the research doc, pending NIK's sign-off):

| Wave | Cities | Gate to open the next wave |
|---|---|---|
| Pilot | Bengaluru | Gate A |
| Wave 1 | Delhi NCR, Mumbai, Hyderabad, Pune | Gate B |
| Wave 2 | Chennai, Kolkata, Ahmedabad, Jaipur, Lucknow | Gate C |
| Wave 3 | Patna and the remaining Tier 2 cities in `backend/src/seed/cities.ts` | |

The gate criteria are in the research doc. In code, a city goes live by setting `active: true` on its `City` document. **Note:** `npm run seed` currently sets all 20 seeded cities `active: true`; before a production launch the seed must respect the wave plan (see [AGENTS](AGENTS.md#6-known-gaps-and-traps)).

## 7. Open product decisions

These are behaviours the code implements one way without a recorded decision. Each needs NIK's call.

1. **Who keeps the cancellation fee?** Today the fee is simply not refunded to the buyer; the seller receives nothing. Decide whether the seller is compensated for a wasted pickup.
2. **Delivery and protection fees on refunds.** QC failure, approved returns and cancellations refund everything the buyer paid, including the ₹99 delivery fee. Confirm that BidMart absorbs the delivery cost.
3. **Sellers without a payout account.** A sale can complete before the seller has added UPI or a bank account; the payout then fails and is retried every 15 minutes indefinitely. Decide whether to require a payout account before listing or before pickup.
4. **Buyer cancellation while out for delivery.** The shared transition table allows it; the web app hides the button at that stage. Pick one.
5. **Listing price floor of ₹100** in the API versus ₹1 in the database model. Confirm ₹100.
6. **Report listing / user**: decide the workflow (who reviews, what auto-hides) before building it.

## 8. Out of scope

- Holding inventory or selling first-party stock.
- Timed auctions.
- Cash on delivery.
- Wallet top-ups or withdrawals.
- Cross-city orders (an order is always within one city; pickup and delivery are local).
