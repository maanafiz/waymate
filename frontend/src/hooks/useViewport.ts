import { useEffect, useState } from "react"

const read = () => ({
  desktop: window.matchMedia("(min-width: 768px)").matches,
  height: window.innerHeight,
})

/** Viewport facts that update on resize and rotation. */
export function useViewport() {
  const [viewport, setViewport] = useState(read)
  useEffect(() => {
    const update = () => setViewport(read())
    window.addEventListener("resize", update)
    return () => window.removeEventListener("resize", update)
  }, [])
  return viewport
}
