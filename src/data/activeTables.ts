import { useCallback, useEffect, useState } from 'react'
import { isActive } from '../domain/time'
import { loadActiveNights, type Night } from './api'

const POLL_MS = 15_000

/** The last answer, so moving between screens doesn't blink. */
let last: Night[] | null = null

/** Everyone's active tables, newest first. `nights` is null until the first answer. */
export function useActiveTables() {
  const [nights, setNights] = useState(last)
  const [error, setError] = useState<Error | null>(null)
  const reload = useCallback(async () => {
    try {
      last = (await loadActiveNights()).filter((n) => isActive(n))
      setNights(last)
      setError(null)
    } catch (e) {
      setError(e as Error)
    }
  }, [])
  useEffect(() => {
    void reload()
    const wake = () => { if (!document.hidden) void reload() }
    const poll = setInterval(wake, POLL_MS)
    document.addEventListener('visibilitychange', wake)
    window.addEventListener('online', wake)
    return () => {
      clearInterval(poll)
      document.removeEventListener('visibilitychange', wake)
      window.removeEventListener('online', wake)
    }
  }, [reload])
  return { nights, error, reload }
}

/** After ending a table: the next screen asks again instead of showing it for a moment. */
export const forgetActiveTables = () => { last = null }
