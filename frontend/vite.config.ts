import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig, loadEnv } from 'vite'

// In development the web app calls the API through this proxy (/api -> http://localhost:4000), so there
// is no CORS setup and Socket.IO uses the same origin. Set VITE_API_URL to call the API directly instead.
// API_PROXY_TARGET (shell or frontend/.env) points the proxy at an API on another port.
export default defineConfig(({ mode }) => {
  const API = process.env.API_PROXY_TARGET ?? loadEnv(mode, process.cwd(), '').API_PROXY_TARGET ?? 'http://localhost:4000'
  return {
    plugins: [react(), tailwindcss()],
    server: {
      proxy: {
        '/api': { target: API, changeOrigin: true, ws: true, rewrite: (p) => p.replace(/^\/api/, '') },
      },
    },
    preview: {
      proxy: {
        '/api': { target: API, changeOrigin: true, ws: true, rewrite: (p) => p.replace(/^\/api/, '') },
      },
    },
  }
})
