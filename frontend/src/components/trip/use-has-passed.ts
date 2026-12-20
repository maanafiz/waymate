import { useEffect, useState } from "react"

import { minuteOf } from "@/lib/format"

/** Browsers fire a timeout set past this many ms immediately. */
const MAX_TIMEOUT_MS = 2 ** 31 - 1

/**
 * True once the clock minute of `at` is over. `since` is when the caller
 * started looking; an `at` already past by then is true straight away.
 * Otherwise sleeps until exactly that moment with one timeout instead of
 * polling. `null` never passes.
 */
export function useHasPassed(at: Date | null, since: Date) {
  // The `at` (as ms) whose timeout has fired.
  const [firedFor, setFiredFor] = useState<number | null>(null)

  const key = at?.getTime() ?? null
  useEffect(() => {
    if (key === null) return
    const delay = (minuteOf(new Date(key)) + 1) * 60000 - Date.now()
    if (delay > MAX_TIMEOUT_MS) return
    const id = window.setTimeout(() => setFiredFor(key), Math.max(0, delay))
    return () => window.clearTimeout(id)
  }, [key])

  if (at === null) return false
  return firedFor === key || minuteOf(at) < minuteOf(since)
}
