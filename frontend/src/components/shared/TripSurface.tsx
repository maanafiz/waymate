import type { ReactNode } from "react"

/** The box a trip sits in: the trip card and the Add Trip timeline. */
export function TripSurface({ children }: { children: ReactNode }) {
  return <div className="rounded-2xl bg-background p-3 ring-1 ring-border">{children}</div>
}
