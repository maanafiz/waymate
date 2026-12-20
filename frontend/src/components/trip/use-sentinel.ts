import { useEffect, useRef } from "react"

/**
 * Calls `onVisible` when the returned ref's element scrolls into view (with a
 * little margin), for infinite scroll. Re-checks whenever `onVisible` changes,
 * so a sentinel that is still visible after a page loads triggers the next one.
 */
export function useSentinel<T extends Element>(onVisible: () => void, enabled: boolean) {
  const ref = useRef<T | null>(null)
  useEffect(() => {
    const el = ref.current
    if (!el || !enabled) return
    const io = new IntersectionObserver(
      (e) => e[0].isIntersecting && onVisible(),
      { rootMargin: "200px" },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [enabled, onVisible])
  return ref
}
