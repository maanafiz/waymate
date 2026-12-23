import { useEffect } from "react"

/**
 * Keeps the screen on while the component is shown, where the browser allows
 * it: a locked phone stops sending GPS. The browser drops the lock when the
 * page is hidden, so it is asked for again when the page comes back.
 */
export function useWakeLock() {
  useEffect(() => {
    if (!("wakeLock" in navigator)) return
    let live = true
    let lock: WakeLockSentinel | null = null
    const acquire = () => {
      if (document.visibilityState !== "visible") return
      navigator.wakeLock.request("screen").then(
        (l) => {
          if (live) lock = l
          else void l.release()
        },
        () => {}, // refused, e.g. low battery: the drive works without it
      )
    }
    acquire()
    document.addEventListener("visibilitychange", acquire)
    return () => {
      live = false
      document.removeEventListener("visibilitychange", acquire)
      void lock?.release()
    }
  }, [])
}
