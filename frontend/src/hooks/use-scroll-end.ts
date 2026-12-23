import { useEffect, useRef, useState, type RefObject } from "react"

type End = "top" | "bottom"

/**
 * Watches the scrolling box directly around the element.
 * `overflows`: there is something to scroll.
 * `hit`: the end the person scrolled into; for a box that fits, any try to scroll is the bottom.
 * Scrolling done by code never counts, and a change of `content` clears the hit.
 */
export function useScrollEnd(ref: RefObject<HTMLElement | null>, content: unknown) {
  const [overflows, setOverflows] = useState(false)
  const [hit, setHit] = useState<{ end: End | null; content: unknown } | null>(null)
  const current = useRef(content)
  useEffect(() => {
    current.current = content
  }, [content])

  useEffect(() => {
    const el = ref.current
    const box = el?.parentElement
    if (!el || !box) return
    // The content the person last touched the box with: a scroll after it changed is ours, not theirs.
    let touched: unknown
    let fingerY = 0

    const fits = () => box.scrollHeight <= box.clientHeight + 1
    const end = (): End | null => {
      if (fits() || box.scrollTop >= box.scrollHeight - box.clientHeight - 1) return "bottom"
      return box.scrollTop <= 1 ? "top" : null
    }
    const report = (next: End | null) =>
      setHit((h) => (h?.end === next && h.content === current.current ? h : { end: next, content: current.current }))
    const touch = () => (touched = current.current)
    /** A push against an end the box is already at moves nothing, so no scroll event comes. */
    const push = (down: boolean) => {
      touch()
      const at = end()
      if (at && (fits() || (at === "bottom") === down)) report(at)
    }

    const stop = new AbortController()
    const on = { passive: true, signal: stop.signal }
    box.addEventListener("pointerdown", touch, on)
    box.addEventListener("keydown", touch, on)
    box.addEventListener("wheel", (e) => e.deltaY !== 0 && push(e.deltaY > 0), on)
    box.addEventListener("touchstart", (e) => (fingerY = e.touches[0].clientY), on)
    box.addEventListener(
      "touchmove",
      (e) => {
        const moved = fingerY - e.touches[0].clientY
        if (Math.abs(moved) > 10) push(moved > 0)
      },
      on,
    )
    box.addEventListener("scroll", () => touched === current.current && report(end()), on)

    const observer = new ResizeObserver(() => setOverflows(!fits()))
    observer.observe(el)
    observer.observe(box)
    return () => {
      stop.abort()
      observer.disconnect()
    }
  }, [ref])

  return { overflows, hit: hit && hit.content === content ? hit.end : null }
}
