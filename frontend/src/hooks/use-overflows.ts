import { useEffect, useState, type RefObject } from "react"

/** True while the element is taller than the scrolling box directly around it. */
export function useOverflows(ref: RefObject<HTMLElement | null>) {
  const [overflows, setOverflows] = useState(false)
  useEffect(() => {
    const content = ref.current
    const box = content?.parentElement
    if (!content || !box) return
    const observer = new ResizeObserver(() => setOverflows(box.scrollHeight > box.clientHeight + 1))
    observer.observe(content)
    observer.observe(box)
    return () => observer.disconnect()
  }, [ref])
  return overflows
}
