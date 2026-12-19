import { useSyncExternalStore } from "react"

/**
 * Google calls window.gm_authFailure when it rejects the API key (wrong key,
 * API not enabled, or referrer not allowed). The map library doesn't report
 * this, so we listen for it ourselves.
 */
let failed = false
const listeners = new Set<() => void>()

declare global {
  interface Window {
    gm_authFailure?: () => void
  }
}

window.gm_authFailure = () => {
  failed = true
  listeners.forEach((notify) => notify())
}

function subscribe(notify: () => void) {
  listeners.add(notify)
  return () => listeners.delete(notify)
}

/** True once Google has rejected the Maps API key. */
export function useMapsAuthFailure() {
  return useSyncExternalStore(subscribe, () => failed)
}
