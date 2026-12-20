import type { ReactNode } from "react"

/** A label above one Add Trip input. */
export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2 type-body font-semibold">
      <span>{label}</span>
      {children}
    </div>
  )
}
