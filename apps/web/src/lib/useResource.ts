import { useCallback, useEffect, useRef, useState } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import { ApiError } from './api'

export interface Resource<T> {
  data: T | undefined
  error: ApiError | undefined
  loading: boolean
  /** Refetch without clearing what is on screen (used after actions and socket events). */
  reload: () => Promise<void>
  setData: Dispatch<SetStateAction<T | undefined>>
}

/** Loads data from the API when `deps` change. Stale responses (from earlier deps) are ignored. */
export function useResource<T>(load: (() => Promise<T>) | null, deps: unknown[]): Resource<T> {
  const [data, setData] = useState<T>()
  const [error, setError] = useState<ApiError>()
  const [loading, setLoading] = useState(!!load)
  const seq = useRef(0)
  const loader = useRef(load)
  loader.current = load

  const run = useCallback(async (clear: boolean) => {
    const fn = loader.current
    const mine = ++seq.current
    if (!fn) {
      setLoading(false)
      return
    }
    if (clear) {
      setLoading(true)
      setData(undefined)
    }
    try {
      const value = await fn()
      if (mine !== seq.current) return
      setData(value)
      setError(undefined)
    } catch (err) {
      if (mine !== seq.current) return
      setError(err instanceof ApiError ? err : new ApiError(0, 'Something went wrong. Please try again.'))
    } finally {
      if (mine === seq.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    void run(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- deps are the caller's
  }, deps)

  const reload = useCallback(() => run(false), [run])
  return { data, error, loading, reload, setData }
}
