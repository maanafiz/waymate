import { useEffect, useState } from "react"

/** Current time, refreshed every 30 seconds while `active`. */
export function useNow(active: boolean) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    if (!active) return
    const id = window.setInterval(() => setNow(new Date()), 30000)
    return () => window.clearInterval(id)
  }, [active])
  return now
}
