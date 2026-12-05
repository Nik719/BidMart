# BidMart: Setup

From a fresh clone to a running app with demo data, then the commands you use day to day. Commands are shown for PowerShell on Windows (NIK's machine); they are the same in bash except where noted.

## 1. What runs where

| Piece | Folder | Local address | Started by |
|---|---|---|---|
| MongoDB 7 (replica set `rs0`) | Docker | `localhost:27017`, database `bidmart` | `docker compose up -d` |
| Redis 7 (optional, settlement jobs) | Docker | `localhost:6379` | `docker compose up -d` |
| API (Express + Socket.IO) | `backend/` | http://localhost:4100 | `npm run dev` in `backend` |
| Web app (Vite + React) | `frontend/` | http://localhost:5173 | `npm run dev` in `frontend` |

The API defaults to port 4000; on NIK's PC that port is taken, so `backend/.env` sets `PORT=4100` and `frontend/.env` points the dev proxy there. If 4000 is free on your machine you can leave both at their defaults.

## 2. Prerequisites

- **Node.js 22 LTS or newer** and npm. The backend scripts use `node --env-file-if-exists`, a recent Node flag; if you see `bad option: --env-file-if-exists`, upgrade Node.
- **Docker Desktop** (for MongoDB and Redis). Alternatively a MongoDB 7 replica set and Redis you run yourself.
- Git.
- Optional: **MongoDB Compass** to browse data.

## 3. First run

```powershell
# 1. Install all three workspaces (shared, backend, frontend) from the repo root
npm install

# 2. Start MongoDB (replica set, initiated automatically) and Redis
docker compose up -d
docker ps                     # bidmart-mongo should become "healthy" within ~30 s

# 3. Backend config
cd backend
Copy-Item .env.example .env   # bash: cp .env.example .env
```

Edit `backend/.env`:

```ini
PORT=4100
MONGO_URL=mongodb://localhost:27017/bidmart?replicaSet=rs0&directConnection=true
REDIS_URL=redis://localhost:6379
JWT_SECRET=<at least 32 random characters>
PUBLIC_URL=http://localhost:4100
CORS_ORIGINS=http://localhost:5173
DEMO_OTP=123456
```

Generate a secret with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. Leave the provider variables on `mock`.

```powershell
# 4. Load cities and demo data (WIPES users, listings, orders in the bidmart database)
npm run seed -- --demo

# 5. Start the API (keep this terminal open)
npm run dev                   # logs "BidMart API on http://localhost:4100"
```

In a second terminal:

```powershell
cd frontend
Copy-Item .env.example .env   # only if frontend/.env does not exist yet
# make sure it contains:  API_PROXY_TARGET=http://localhost:4100
npm run dev                   # http://localhost:5173
```

Open http://localhost:5173, pick a city, and sign in.

## 4. Demo accounts

All use code **123456** while `DEMO_OTP` is set. In development builds the login page lists them.

| Phone | Who | City |
|---|---|---|
| 9000000001 | Buyer (has ₹99 wallet, 500 points, saved address) | Bengaluru |
| 9000000002 | Seller Ravi (verified) | Bengaluru |
| 9000000003 | Seller Sneha | Mumbai |
| 9000000004 | Seller Priya | Patna |
| 9000000005 | Ops, Bengaluru only | Bengaluru |
| 9000000006 | Admin, all cities | Bengaluru |
| 9000000007 to 9000000013 | Extra verified sellers | Bengaluru, Delhi, Hyderabad, Pune, Chennai, Kolkata, Mumbai |

Any other valid 10-digit number also works and creates a new account.

## 5. Walk through the full flow

1. As **9000000001**, open a Bengaluru item, make an offer or tap **Buy now**, and pay. The mock gateway approves at once.
2. As **9000000002** (seller of that item), open **Orders** and schedule a pickup, or skip this and let ops do it.
3. As **9000000005** (ops), open `/ops` or the order page and step it through *picked up → quality check → out for delivery → delivered*.
4. As the buyer, tap **All good** to complete it (seller is paid, both earn 50 points), or **Request return** to test the refund path.
5. As the seller, list an item: it appears in the ops review queue until 9000000005 approves it.

To test a declined payment with the mock gateway, call the API with `payMethod: "fail"`.

## 6. Everyday commands

From the repo root:

| Command | Does |
|---|---|
| `npm run dev` | Frontend dev server |
| `npm run dev:api` | Backend dev server (watch mode) |
| `npm test` | Backend tests |
| `npm run build` | Production build of both |
| `npm run lint` | Frontend lint (oxlint) |
| `npm run seed -- --demo` | Reload demo data |

From `backend/`:

| Command | Does |
|---|---|
| `npm run dev` | `tsx watch` with `.env` |
| `npm run seed` | Sync indexes and upsert the 20 cities (safe, keeps data) |
| `npm run seed -- --demo` | Also wipe and load demo data (refused in production) |
| `npm test` | Integration tests against `bidmart_test` (dropped and recreated per file) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run build` / `npm start` | Bundle to `dist/` with tsup, run it with `.env` |

From `frontend/`: `npm run dev`, `npm run build` (type-check + bundle to `dist/`), `npm run preview`, `npm run lint`.

## 7. Environment variables

### Backend (`backend/.env`, validated by `backend/src/config/env.ts` at startup)

| Variable | Default | Purpose |
|---|---|---|
| `NODE_ENV` | `development` | `production` enables the strict checks below |
| `PORT` | `4000` | API port (4100 on NIK's PC) |
| `MONGO_URL` | required | Must point at a replica set |
| `REDIS_URL` | unset | Enables BullMQ settlement jobs; without it an in-process 15-min sweep runs |
| `JWT_SECRET` | required, ≥ 16 chars (≥ 32 in production) | Signs tokens and salts OTP hashes. Changing it logs everyone out |
| `JWT_TTL` | `7d` | Token lifetime |
| `CORS_ORIGINS` | `http://localhost:5173` | Comma-separated allowed web origins (REST and Socket.IO) |
| `WEB_URL` | first CORS origin | Web app URL; DigiLocker returns sellers to `WEB_URL/sell?kyc=return` |
| `PUBLIC_URL` | `http://localhost:PORT` | Public API URL, used in local photo URLs. Keep it stable: stored photo URLs contain it |
| `STORAGE_PROVIDER`, `UPLOAD_DIR` | `local`, `uploads` | Photo storage |
| `PAYMENTS_PROVIDER`, `SMS_PROVIDER`, `KYC_PROVIDER` | `mock` | Real providers: `razorpay`, `msg91`, `cashfree` |
| `ALLOW_MOCK_PROVIDERS` | `false` | Lets a production-mode staging server run on mocks |
| `DEMO_OTP` | unset | Fixed OTP for mock SMS. Refused in production and with a real SMS provider |
| `RAZORPAY_*`, `MSG91_*`, `CASHFREE_*`, `S3_*` | unset | Provider keys, see [INTEGRATIONS_AND_SECURITY](INTEGRATIONS_AND_SECURITY.md) |

### Frontend (`frontend/.env`)

| Variable | Purpose |
|---|---|
| `API_PROXY_TARGET` | Where the Vite dev/preview proxy sends `/api` (default `http://localhost:4000`; set `http://localhost:4100`) |
| `VITE_API_URL` | Production builds: the API's public URL. Baked into the bundle at build time. Leave unset in development |

Both `.env` files are gitignored. Never commit them.

## 8. Looking at the data

MongoDB Compass → connect to `mongodb://localhost:27017/?replicaSet=rs0&directConnection=true` → database `bidmart`. Collections are described in [DATABASE](DATABASE.md). Tests use the separate `bidmart_test` database.

Reset everything: `docker compose down -v` (deletes the data volume), then `docker compose up -d` and `npm run seed -- --demo`.

## 9. Production build (outline)

Hosting is not chosen yet; this is what any target needs.

- **API:** `npm run build` in `backend`, run `node --env-file-if-exists=.env dist/index.js` (or set env vars in the host). Needs a MongoDB replica set (e.g. Atlas, Mumbai region), Redis, `NODE_ENV=production`, a 32+ char `JWT_SECRET`, real providers (or `ALLOW_MOCK_PROVIDERS=true` for staging), `STORAGE_PROVIDER=s3` if more than one instance, `CORS_ORIGINS`/`WEB_URL` set to the web origin, HTTPS in front. Run `npm run seed` (without `--demo`) once to create cities and indexes. Health check: `GET /health`.
- **Web:** set `VITE_API_URL` to the API URL, `npm run build` in `frontend`, deploy `frontend/dist/` as a static site. `public/_redirects` handles SPA routing on Cloudflare Pages / Netlify.
- Go-live checklist: [INTEGRATIONS_AND_SECURITY §8](INTEGRATIONS_AND_SECURITY.md#8-production-checklist).

## 10. Troubleshooting

| Problem | Fix |
|---|---|
| `Invalid environment: ...` | The message names the bad variable; fix `backend/.env` |
| `Transaction numbers are only allowed on a replica set member` | `MONGO_URL` points at a standalone MongoDB. Use the Docker one with `replicaSet=rs0&directConnection=true` |
| API hangs ~10 s then `MongoServerSelectionError` | `docker compose up -d`; wait until `bidmart-mongo` is healthy |
| `EADDRINUSE` | Port in use; change `PORT` and `API_PROXY_TARGET` together |
| Web app says "You seem to be offline" | API not running, or `API_PROXY_TARGET` wrong. Restart the frontend dev server after editing `frontend/.env` |
| Cannot list an item: "Verify your ID" | Tap verify on the Sell page (mock verifies instantly), or use seller 9000000002 |
| "Pincode is not in <city>" | Use a pincode of the chosen city (e.g. 560034 for Bengaluru) |
| Login code rejected after many tries | 5 wrong tries lock the code; request a new one after 30 s |
| Order stays "delivered" after 3 days | Without Redis the sweep runs every 15 min while the API is running |

More: [AGENTS §5](AGENTS.md#5-debugging).
