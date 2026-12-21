/** The assessment's target: the first words within this long, or give up. */
export const FIRST_TEXT_MS = 10_000
/** Once text is flowing, the whole answer gets this long. */
export const TOTAL_MS = 30_000

/** One signal that aborts on a slow start, a slow answer or the caller giving up. */
export function llmDeadline(signal: AbortSignal | undefined, firstTextMs = FIRST_TEXT_MS, totalMs = TOTAL_MS) {
  const late = new AbortController()
  const first = setTimeout(() => late.abort(), firstTextMs)
  const total = setTimeout(() => late.abort(), totalMs)
  return {
    signal: signal ? AbortSignal.any([signal, late.signal]) : late.signal,
    get timedOut() {
      return late.signal.aborted
    },
    started: () => clearTimeout(first),
    done() {
      clearTimeout(first)
      clearTimeout(total)
    },
  }
}
