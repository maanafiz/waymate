import { useEffect, useState } from "react"

import { minuteOf } from "./time"

/**
 * True once the clock minute of `at` is over. Sleeps until exactly that moment
 * with one timeout instead of polling. `null` never passes.
 */
export function useHasPassed(at: Date | null) {
  const [mountedAt] = useState(() => new Date())
  // The `at` (as ms) whose timeout has fired.
  const [firedFor, setFiredFor] = useState<number | null>(null)

  const key = at?.getTime() ?? null
  useEffect(() => {
    if (key === null) return
    const delay = (minuteOf(new Date(key)) + 1) * 60000 - Date.now()
    const id = window.setTimeout(() => setFiredFor(key), Math.max(0, delay))
    return () => window.clearTimeout(id)
  }, [key])

  if (at === null) return false
  return firedFor === key || minuteOf(at) < minuteOf(mountedAt)
}
