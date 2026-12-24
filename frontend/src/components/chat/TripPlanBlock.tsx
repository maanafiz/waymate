import { useEffect, useState } from "react"

import type { ArrivalCheck, MessagePart } from "@/domain/chat"
import type { Route, RoutePoint } from "@/domain/route"
import { CURRENT_LOCATION, isGpsStart } from "@/domain/trip"
import { fmtWhen, formatDuration } from "@/lib/format"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { TripCard } from "@/components/trip/card/TripCard"
import { routeTitle } from "@/components/trip/card/place"
import type { TripService } from "@/services"

type PlanPart = Extract<MessagePart, { type: "trip-plan" }>

/**
 * One route lookup per plan, shared across remounts (the chat panel unmounts
 * when closed). `fresh` is true only for the call that started the lookup.
 */
const lookups = new WeakMap<PlanPart, Promise<Route>>()

type State = { status: "loading" } | { status: "ready"; route: Route } | { status: "error" }

interface TripPlanBlockProps {
  part: PlanPart
  service: TripService
  /** The route was found: App can preview it on the map. Runs once per plan. */
  onResolved?: (route: Route) => void
  /**
   * The user pressed Start trip. A plan never starts a trip by itself.
   * `from` is the start, or null for a device position the server could not name (its address is then looked up).
   * `tripId` is the planned trip on the server, which the start turns into the started trip.
   */
  onStart: (route: Route, from: RoutePoint | null, tripId?: string) => void
}

/** How the plan fits its times, from the check the server made: "Arrive 4:12 PM · 18 min to spare". */
function Arrival({ arrival }: { arrival: ArrivalCheck }) {
  const { at, leaveBy, stopMinutes, spareMinutes, lateMinutes } = arrival
  const late = lateMinutes !== undefined
  const fit = late
    ? `${formatDuration(lateMinutes)} late${leaveBy ? " if you leave now" : ""}`
    : leaveBy
      ? `leave by ${fmtWhen(new Date(leaveBy))} to be on time`
      : spareMinutes !== undefined
        ? `${formatDuration(spareMinutes)} to spare`
        : null
  return (
    <p className={cn("px-1 type-meta", late ? "text-destructive" : "text-muted-foreground")}>
      <span className="font-semibold">
        Arrive {fmtWhen(new Date(at))}
        {fit && ` · ${fit}`}
      </span>
      {stopMinutes > 0 && ` · includes ${formatDuration(stopMinutes)} at stops`}
    </p>
  )
}

/** A suggested trip. The model gives places and a time; our service finds the route. */
export function TripPlanBlock({ part, service, onResolved, onStart }: TripPlanBlockProps) {
  const [state, setState] = useState<State>({ status: "loading" })

  useEffect(() => {
    let live = true
    let lookup = lookups.get(part)
    const fresh = !lookup
    if (!lookup) {
      lookup = service.getDrivingRoute(part.request)
      lookups.set(part, lookup)
    }
    lookup.then(
      (route) => {
        if (!live) return
        setState({ status: "ready", route })
        if (fresh) onResolved?.(route)
      },
      () => {
        lookups.delete(part) // let a later mount try again
        if (live) setState({ status: "error" })
      },
    )
    return () => {
      live = false
    }
    // onResolved is a fresh closure each render; the lookup is keyed by the part.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [part, service])

  if (state.status === "loading") {
    return <p className="type-body text-muted-foreground">Finding the route…</p>
  }
  if (state.status === "error") {
    return <p className="type-body text-destructive">Couldn't find a route for this plan.</p>
  }
  const { route } = state
  return (
    <div className="flex flex-col gap-3">
      <TripCard
        title={routeTitle(route.origin.label, route.legs)}
        from={route.origin.label}
        legs={route.legs}
        timing={
          part.departAt ? { kind: "scheduled", leaveAt: new Date(part.departAt) } : { kind: "now" }
        }
      />
      {part.arrival && <Arrival arrival={part.arrival} />}
      <Button
        size="lg"
        className="w-full rounded-xl"
        onClick={() => {
          const { from } = part.request
          onStart(route, isGpsStart(from) && from.label === CURRENT_LOCATION ? null : from, part.tripId)
        }}
      >
        Start trip
      </Button>
    </div>
  )
}
