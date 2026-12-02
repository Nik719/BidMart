import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { Socket } from 'socket.io-client'
import { api, getToken, setToken, setUnauthorizedHandler } from '../lib/api'
import type { ApiCity, Me } from '../lib/api'
import { connectSocket } from '../lib/socket'

// Session, city and live-update state. Page data (listings, chats, orders...) is loaded by each page
// from the API; this store only holds what the whole app needs.

const CITY_KEY = 'bidmart.city'

function storedCity(): string | null {
  try {
    return localStorage.getItem(CITY_KEY)
  } catch {
    return null
  }
}

export interface Store {
  /** False until a saved session has been checked with the API. */
  ready: boolean
  loggedIn: boolean
  me: Me | null
  refreshMe: () => Promise<void>
  updateMe: (patch: { name?: string; city?: string; area?: string; address?: string }) => Promise<Me>
  requestOtp: (phone: string) => Promise<void>
  /** Signs in. `isNew` is true for a first login (the app then asks for a name). */
  verifyOtp: (phone: string, code: string) => Promise<{ isNew: boolean; me: Me }>
  logout: () => void

  cities: ApiCity[]
  citiesFailed: boolean
  cityId: string | null
  city: ApiCity | undefined
  setCity: (id: string) => void
  cityPickerOpen: boolean
  setCityPickerOpen: (open: boolean) => void

  socket: Socket | null
  /** Set when a chat changes while the user is elsewhere; cleared on the Chats page. */
  chatDot: boolean
  clearChatDot: () => void
}

const Ctx = createContext<Store | null>(null)

export function AppStoreProvider({ children }: { children: ReactNode }) {
  const [token, setTok] = useState<string | null>(getToken)
  const [me, setMe] = useState<Me | null>(null)
  const [ready, setReady] = useState(!getToken())
  const [cities, setCities] = useState<ApiCity[]>([])
  const [citiesFailed, setCitiesFailed] = useState(false)
  const [cityId, setCityId] = useState<string | null>(storedCity)
  const [cityPickerOpen, setCityPickerOpen] = useState(false)
  const [socket, setSocket] = useState<Socket | null>(null)
  const [chatDot, setChatDot] = useState(false)

  const rememberCity = (id: string) => {
    setCityId(id)
    try {
      localStorage.setItem(CITY_KEY, id)
    } catch {
      /* ignore */
    }
  }

  const logout = useCallback(() => {
    setToken(null)
    setTok(null)
    setMe(null)
    setChatDot(false)
  }, [])

  useEffect(() => {
    setUnauthorizedHandler(logout)
  }, [logout])

  const refreshMe = useCallback(async () => {
    if (!getToken()) return
    const m = await api.me()
    setMe(m)
  }, [])

  // Restore a saved session.
  useEffect(() => {
    if (!token) {
      setReady(true)
      return
    }
    let cancelled = false
    api
      .me()
      .then((m) => {
        if (cancelled) return
        setMe(m)
        // A signed-in user's city follows their profile, unless they never set one.
        if (m.city) rememberCity(m.city)
      })
      .catch(() => {
        /* 401 already signed out; on a network error keep the token and show the app logged out */
      })
      .finally(() => !cancelled && setReady(true))
    return () => {
      cancelled = true
    }
  }, [token])

  useEffect(() => {
    api
      .cities()
      .then((r) => setCities(r.items))
      .catch(() => setCitiesFailed(true))
  }, [])

  // One socket per session.
  useEffect(() => {
    if (!token || !me) return
    const s = connectSocket(token)
    setSocket(s)
    const onThread = () => {
      if (!window.location.pathname.startsWith('/chats')) setChatDot(true)
    }
    s.on('thread:updated', onThread)
    return () => {
      s.off('thread:updated', onThread)
      s.disconnect()
      setSocket(null)
    }
    // Reconnect only when the user changes, not on every profile refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, me?.id])

  const meRef = useRef(me)
  meRef.current = me

  const store = useMemo<Store>(
    () => ({
      ready,
      loggedIn: !!me,
      me,
      refreshMe,
      updateMe: async (patch) => {
        const m = await api.updateMe(patch)
        setMe((prev) => ({ ...prev, ...m }))
        return m
      },
      requestOtp: async (phone) => {
        await api.requestOtp(phone)
      },
      verifyOtp: async (phone, code) => {
        const r = await api.verifyOtp(phone, code)
        setToken(r.token)
        let m: Me = r.user
        // First login, or an account without a city: save the city they were browsing.
        const browsing = storedCity()
        if (!m.city && browsing) m = await api.updateMe({ city: browsing }).catch(() => m)
        m = await api.me().catch(() => m)
        if (m.city) rememberCity(m.city)
        setMe(m)
        setTok(r.token)
        return { isNew: r.isNew || !m.name, me: m }
      },
      logout,

      cities,
      citiesFailed,
      cityId,
      city: cities.find((c) => c.id === cityId),
      setCity: (id) => {
        rememberCity(id)
        if (meRef.current && meRef.current.city !== id)
          api
            .updateMe({ city: id })
            .then((m) => setMe((prev) => ({ ...prev, ...m })))
            .catch(() => undefined)
      },
      cityPickerOpen,
      setCityPickerOpen,

      socket,
      chatDot,
      clearChatDot: () => setChatDot(false),
    }),
    [ready, me, refreshMe, logout, cities, citiesFailed, cityId, cityPickerOpen, socket, chatDot],
  )

  return <Ctx.Provider value={store}>{children}</Ctx.Provider>
}

export function useStore(): Store {
  const v = useContext(Ctx)
  if (!v) throw new Error('useStore must be used inside AppStoreProvider')
  return v
}

/** Runs `handler` for a socket event while the component is mounted. */
export function useSocketEvent<T>(event: string, handler: (payload: T) => void) {
  const { socket } = useStore()
  const ref = useRef(handler)
  ref.current = handler
  useEffect(() => {
    if (!socket) return
    const fn = (p: T) => ref.current(p)
    socket.on(event, fn)
    return () => {
      socket.off(event, fn)
    }
  }, [socket, event])
}

/** Refetch after the socket reconnects, since events sent while offline are not replayed. */
export function useOnReconnect(handler: () => void) {
  const { socket } = useStore()
  const ref = useRef(handler)
  ref.current = handler
  useEffect(() => {
    if (!socket) return
    const fn = () => ref.current()
    socket.io.on('reconnect', fn)
    return () => {
      socket.io.off('reconnect', fn)
    }
  }, [socket])
}
