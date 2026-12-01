import { lazy, Suspense } from 'react'
import type { ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { Layout } from './components/Layout'
import Browse from './pages/Browse'
import Home from './pages/Home'
import ItemDetail from './pages/ItemDetail'
import Login from './pages/Login'
import { NotFound, Policies, Safety } from './pages/InfoPages'
import { AppStoreProvider, useStore } from './store/AppStore'

// Logged-in areas load on demand to keep the first page small on mobile networks.
const Checkout = lazy(() => import('./pages/Checkout'))
const Orders = lazy(() => import('./pages/Orders'))
const OrderDetail = lazy(() => import('./pages/OrderDetail'))
const ChatList = lazy(() => import('./pages/Chats').then((m) => ({ default: m.ChatList })))
const ChatThread = lazy(() => import('./pages/Chats').then((m) => ({ default: m.ChatThread })))
const Sell = lazy(() => import('./pages/Sell'))
const MyListings = lazy(() => import('./pages/MyListings'))
const Account = lazy(() => import('./pages/Account'))
const WalletPage = lazy(() => import('./pages/WalletPoints').then((m) => ({ default: m.WalletPage })))
const PointsPage = lazy(() => import('./pages/WalletPoints').then((m) => ({ default: m.PointsPage })))
const Donate = lazy(() => import('./pages/Donate'))
const Ops = lazy(() => import('./pages/Ops'))

function RequireLogin({ children }: { children: ReactNode }) {
  const { state } = useStore()
  const loc = useLocation()
  if (!state.loggedIn) return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname)}`} replace />
  return <>{children}</>
}

const guard = (el: ReactNode) => <RequireLogin>{el}</RequireLogin>

export default function App() {
  return (
    <AppStoreProvider>
      <BrowserRouter>
        <Suspense fallback={<p className="p-8 text-center text-sm text-stone-500">Loading…</p>}>
          <Routes>
            <Route element={<Layout />}>
              <Route index element={<Home />} />
              <Route path="browse" element={<Browse />} />
              <Route path="item/:id" element={<ItemDetail />} />
              <Route path="login" element={<Login />} />
              <Route path="policies" element={<Policies />} />
              <Route path="how-it-works" element={<Policies />} />
              <Route path="safety" element={<Safety />} />
              <Route path="checkout/:id" element={guard(<Checkout />)} />
              <Route path="orders" element={guard(<Orders />)} />
              <Route path="orders/:id" element={guard(<OrderDetail />)} />
              <Route path="chats" element={guard(<ChatList />)} />
              <Route path="chats/:id" element={guard(<ChatThread />)} />
              <Route path="sell" element={guard(<Sell />)} />
              <Route path="selling" element={guard(<MyListings />)} />
              <Route path="account" element={guard(<Account />)} />
              <Route path="wallet" element={guard(<WalletPage />)} />
              <Route path="points" element={guard(<PointsPage />)} />
              <Route path="donate" element={guard(<Donate />)} />
              <Route path="ops" element={guard(<Ops />)} />
              <Route path="*" element={<NotFound />} />
            </Route>
          </Routes>
        </Suspense>
      </BrowserRouter>
    </AppStoreProvider>
  )
}
