/**
 * The Waymate "W", drawn as a route with an amber start dot. It takes its color from the text
 * color. The end stop is hollow in the logo; use `solidEnd` at icon size, where a ring blurs.
 */
export function WaymateW({
  className,
  lineClassName,
  solidEnd = false,
}: {
  className?: string
  /** For moving the line on its own. Its length counts as 100 in dash values. */
  lineClassName?: string
  solidEnd?: boolean
}) {
  return (
    <svg viewBox="0 0 56 46" className={className} fill="none" aria-hidden>
      <path
        className={lineClassName}
        pathLength={100}
        d="M6 6 L18 40 L30 12 L42 40 L50 6"
        stroke="currentColor"
        strokeWidth="7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="6" cy="6" r="6" fill="var(--brand-amber)" />
      {solidEnd ? (
        <circle cx="50" cy="6" r="5.5" fill="currentColor" />
      ) : (
        <circle cx="50" cy="6" r="4" fill="var(--map-cream)" stroke="currentColor" strokeWidth="3" />
      )}
    </svg>
  )
}
