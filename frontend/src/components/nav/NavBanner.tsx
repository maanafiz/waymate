import type { ComponentType } from "react"
import {
  ArrowUp,
  CornerUpLeft,
  CornerUpRight,
  Flag,
  Loader2,
  RouteOff,
  SatelliteDish,
  TriangleAlert,
  Undo2,
} from "lucide-react"

import type { RouteStep } from "@/domain/route"
import { cn } from "@/lib/utils"
import { formatDistance } from "@/lib/format"

export type Maneuver = RouteStep["maneuver"]

export type NavStatus =
  | "ok"
  | "off-route"
  | "rerouting"
  | "reroute-failed"
  | "gps-weak"
  | "gps-lost"

export interface NavBannerProps {
  maneuver: Maneuver
  /** Street or place the instruction refers to. */
  street?: string
  /** Metres until the maneuver. */
  distanceM: number
  /** The driver is at the stop now. */
  arrived?: boolean
  status?: NavStatus
  className?: string
}

const MANEUVER_ICON: Record<Maneuver, ComponentType<{ className?: string }>> = {
  left: CornerUpLeft,
  right: CornerUpRight,
  straight: ArrowUp,
  uturn: Undo2,
  arrive: Flag,
}

function instruction(maneuver: Maneuver, street?: string, arrived?: boolean): string {
  const onto = street ? ` onto ${street}` : ""
  switch (maneuver) {
    case "left":
      return `Turn left${onto}`
    case "right":
      return `Turn right${onto}`
    case "straight":
      return street ? `Continue on ${street}` : "Continue straight"
    case "uturn":
      return "Make a U-turn"
    case "arrive":
      if (arrived) return street ? `You've arrived at ${street}` : "You've arrived"
      return street ? `You will arrive at ${street}` : "You will arrive"
  }
}

const ALERTS: Record<
  Exclude<NavStatus, "ok">,
  {
    text: string
    icon: ComponentType<{ className?: string }>
    tone: "amber" | "red"
    spin?: boolean
  }
> = {
  "off-route": { text: "You've left the route", icon: RouteOff, tone: "amber" },
  rerouting: {
    text: "Finding a new route…",
    icon: Loader2,
    tone: "amber",
    spin: true,
  },
  "reroute-failed": {
    text: "Couldn't update your route. Keep following the last directions.",
    icon: TriangleAlert,
    tone: "red",
  },
  "gps-weak": {
    text: "GPS signal is weak. Position may be off.",
    icon: SatelliteDish,
    tone: "amber",
  },
  "gps-lost": {
    text: "Lost GPS signal. Showing your last known position.",
    icon: SatelliteDish,
    tone: "red",
  },
}

const TONE = {
  amber: "bg-brand-amber text-white",
  red: "bg-destructive text-white",
} as const

/**
 * Top banner of the driving screen: the next maneuver, or an alert state.
 * Presentational only; the driving screen decides the current step and status.
 */
export function NavBanner({
  maneuver,
  street,
  distanceM,
  arrived = false,
  status = "ok",
  className,
}: NavBannerProps) {
  const alert = status === "ok" ? null : ALERTS[status]
  const Icon = alert ? alert.icon : MANEUVER_ICON[maneuver]
  const showDistance = !alert && !arrived

  return (
    <div
      role={alert ? "alert" : "status"}
      aria-live={alert ? "assertive" : "polite"}
      className={cn(
        "flex items-center gap-4 rounded-3xl px-4 py-3 shadow-xl ring-1 ring-black/10",
        alert ? TONE[alert.tone] : "bg-primary text-primary-foreground",
        "w-full md:max-w-[340px]",
        className
      )}
    >
      <Icon
        aria-hidden
        className={cn("size-10 shrink-0", alert?.spin && "animate-spin")}
      />
      <div className="min-w-0 flex-1">
        {alert ? (
          <p className="type-body font-semibold">{alert.text}</p>
        ) : (
          <>
            {showDistance && (
              <p className="type-display">
                {formatDistance(distanceM)}
              </p>
            )}
            <p
              className={cn(
                "truncate type-body font-medium opacity-90",
                showDistance && "mt-1"
              )}
            >
              {instruction(maneuver, street, arrived)}
            </p>
          </>
        )}
      </div>
    </div>
  )
}
