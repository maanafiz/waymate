import { useState } from "react"
import { Route as RouteIcon } from "lucide-react"
import type { Route } from "@/domain/route"
import { NoRouteError, type RouteResult, type TripRequest } from "@/domain/trip"
import type { TripService } from "@/services/trip-service"
import { Panel } from "@/components/shared/Panel"
import type { TripDraft } from "./use-trip-draft"
import { AddTripForm } from "./AddTripForm"
import { RouteSummary } from "../card/RouteSummary"
import { NoRoute, RouteError, RouteLoading } from "./TripStates"

type State =
  | { kind: "form" }
  | { kind: "loading" }
  | { kind: "summary"; route: RouteResult; req: TripRequest }
  | { kind: "no-route" }
  | { kind: "error"; action: "find" | "start"; req: TripRequest }

export function AddTripPanel({
  service,
  onClose,
  onStartTrip,
  draft,
  gpsBlocked,
  focusFrom,
}: {
  service: TripService
  onClose: () => void
  onStartTrip: (route: Route, from: string | null) => void
  /** Owned by the parent so the text survives closing the panel. */
  draft: TripDraft
  gpsBlocked?: boolean
  focusFrom?: boolean
}) {
  const [state, setState] = useState<State>({ kind: "form" })

  async function find(req: TripRequest) {
    setState({ kind: "loading" })
    try {
      setState({ kind: "summary", route: await service.findRoute(req), req })
    } catch (e) {
      setState(
        e instanceof NoRouteError
          ? { kind: "no-route" }
          : { kind: "error", action: "find", req }
      )
    }
  }

  async function start(req: TripRequest) {
    setState({ kind: "loading" })
    try {
      onStartTrip(await service.getDrivingRoute(req), req.from)
    } catch {
      setState({ kind: "error", action: "start", req })
    }
  }

  const back = () => setState({ kind: "form" })

  return (
    <Panel
      icon={<RouteIcon className="size-4" />}
      title="Add Trip"
      onClose={onClose}
      onBack={state.kind === "form" || state.kind === "loading" ? undefined : back}
      backLabel="Back to edit trip"
    >
      <div className="flex flex-col gap-4 p-4">
      {state.kind === "form" && (
        <AddTripForm draft={draft} onSubmit={find} gpsBlocked={gpsBlocked} focusFrom={focusFrom} />
      )}
      {state.kind === "loading" && <RouteLoading />}
      {state.kind === "summary" && (
        <RouteSummary
          route={state.route}
          from={state.req.from}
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
