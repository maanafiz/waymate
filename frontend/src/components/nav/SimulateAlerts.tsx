import { useState } from "react"

import { cn } from "@/lib/utils"
import type { NavStatus } from "./NavBanner"

/**
 * MOCK ONLY. Demo buttons that force the driving alert states so they can be
 * seen before real GPS exists. Delete this file (and its use in DrivingScreen)
 * when real position tracking lands.
 */
const OPTIONS: { status: NavStatus; label: string }[] = [
  { status: "off-route", label: "Off route" },
  { status: "rerouting", label: "Rerouting" },
  { status: "reroute-failed", label: "Reroute failed" },
  { status: "gps-weak", label: "GPS weak" },
  { status: "gps-lost", label: "GPS lost" },
  { status: "ok", label: "Back to normal" },
]

export interface SimulateAlertsProps {
  status: NavStatus
  onChange: (status: NavStatus) => void
}

export function SimulateAlerts({ status, onChange }: SimulateAlertsProps) {
  const [open, setOpen] = useState(false)

  return (
    <div className="flex flex-col items-start gap-2">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="rounded-full bg-card px-3 py-1.5 type-meta font-medium shadow-lg ring-1 ring-border"
      >
        Simulation {open ? "▾" : "▸"}
      </button>
      {open && (
        <div className="flex max-w-[340px] flex-wrap gap-1.5 rounded-2xl bg-card p-2 shadow-lg ring-1 ring-border">
          <p className="w-full px-1 type-meta text-muted-foreground">
            Demo only: forces an alert state.
          </p>
          {OPTIONS.map((o) => (
            <button
              key={o.status}
              type="button"
              onClick={() => onChange(o.status)}
              className={cn(
                "rounded-full px-2.5 py-1 type-meta font-medium ring-1 ring-border",
                status === o.status && "bg-primary text-primary-foreground"
              )}
            >
              {o.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
