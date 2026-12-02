# BidMart frontend

React 19 + TypeScript + Vite web app. It talks to the backend (`../backend`) only over HTTP
and Socket.IO, using the typed client in `src/lib/api.ts`. Business rules come from `../shared`.

## Run

```bash
npm install          # once, from the repo root
cd frontend
npm run dev          # http://localhost:5173, proxies /api to the backend on :4000
npm run build        # type-check + production build into dist/
npm run preview      # serve the production build
npm run lint
```

Start the backend first (see `../backend/README.md`), or set `API_PROXY_TARGET` to point the
dev proxy at another API. For a production build that calls the API directly, set
`VITE_API_URL` (see `.env.example`). `dist/` is a static site; `public/_redirects` handles SPA
routing on Cloudflare Pages or Netlify.
