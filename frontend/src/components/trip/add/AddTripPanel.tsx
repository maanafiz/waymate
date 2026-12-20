import { useState } from "react"
import { Route as RouteIcon } from "lucide-react"
import { fieldErrors, type FieldErrors } from "@/api/client"
import type { Route, RoutePoint } from "@/domain/route"
import type { LatLng } from "@/lib/geo"
import { useReverseGeocode } from "@/hooks/use-reverse-geocode"
import { NoRouteError, type RouteResult, type TripRequest } from "@/domain/trip"
import type { TripService } from "@/services/trip-service"
import { Panel } from "@/components/shared/Panel"
import type { TripDraft } from "./use-trip-draft"
import { AddTripForm } from "./AddTripForm"
import { RouteSummary } from "../card/RouteSummary"
import { NoRoute, RouteError, RouteLoading } from "./TripStates"

type State =
  | { kind: "form"; errors?: FieldErrors }
  | { kind: "loading" }
  | { kind: "summary"; route: RouteResult; req: TripRequest }
  | { kind: "no-route" }
  | { kind: "error"; action: "find" | "start"; req: TripRequest }

export function AddTripPanel({
  service,
  onClose,
  onStartTrip,
  draft,
  position,
  gpsBlocked,
  focusFrom,
}: {
  service: TripService
  onClose: () => void
  /** `from` is null when the trip starts from the current location. */
  /** `from` is the start the person chose (marked `gps` for the device position). */
  onStartTrip: (route: Route, from: RoutePoint | null) => void
  /** Owned by the parent so the text survives closing the panel. */
  draft: TripDraft
  /** The device's latest position, or null until there is a fix. */
  position: LatLng | null
  gpsBlocked?: boolean
  focusFrom?: boolean
}) {
  const [state, setState] = useState<State>({ kind: "form" })
  // Here, not in the form, so going back from the summary does not look the address up again.
  const { address, status: addressStatus } = useReverseGeocode(position)

  async function find(req: TripRequest) {
    setState({ kind: "loading" })
    try {
      setState({ kind: "summary", route: await service.findRoute(req), req })
    } catch (e) {
      const errors = fieldErrors(e)
      setState(
        e instanceof NoRouteError
          ? { kind: "no-route" }
          : errors
            ? { kind: "form", errors }
            : { kind: "error", action: "find", req }
      )
    }
  }

  async function start(req: TripRequest) {
    setState({ kind: "loading" })
    try {
      onStartTrip(await service.getDrivingRoute(req), req.from)
    } catch (e) {
      const errors = fieldErrors(e)
      setState(errors ? { kind: "form", errors } : { kind: "error", action: "start", req })
    }
  }

  const back = () => setState({ kind: "form" })

  return (
    <Panel
      side="left"
      icon={<RouteIcon className="size-4" />}
      title="Add Trip"
      onClose={onClose}
      onBack={state.kind === "form" || state.kind === "loading" ? undefined : back}
      backLabel="Back to edit trip"
    >
      <div className="flex flex-col gap-4 p-4">
      {state.kind === "form" && (
        <AddTripForm draft={draft} gpsAddress={address} gpsAddressStatus={addressStatus} serverErrors={state.errors} onSubmit={find} position={position} gpsBlocked={gpsBlocked} focusFrom={focusFrom} />
      )}
      {state.kind === "loading" && <RouteLoading />}
      {state.kind === "summary" && (
        <RouteSummary
          route={state.route}
          from={state.req.from.label}
          arriveBy={state.req.arriveBy}
          onStart={() => start(state.req)}
        />
      )}
      {state.kind === "no-route" && <NoRoute onBack={back} />}
      {state.kind === "error" && (
        <RouteError onRetry={() => (state.action === "find" ? find(state.req) : start(state.req))} />
      )}
    </div>
    </Panel>
  )
}
