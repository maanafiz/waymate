import { useState } from "react"
import { Route as RouteIcon } from "lucide-react"
import type { Route } from "@/lib/route"
import { NoRouteError, type RouteResult, type TripRequest } from "./types"
import type { TripService } from "./tripService"
import { Panel } from "@/components/panel/Panel"
import type { TripDraft } from "./use-trip-draft"
import { AddTripForm } from "./AddTripForm"
import { RouteSummary } from "./RouteSummary"
import { NoRoute, RouteError, RouteLoading } from "./TripStates"

type State =
  | { kind: "form" }
  | { kind: "loading" }
  | { kind: "summary"; route: RouteResult }
  | { kind: "no-route" }
  | { kind: "error"; retry: () => void }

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
  const [req, setReq] = useState<TripRequest | null>(null)

  async function find(r: TripRequest) {
    setReq(r)
    setState({ kind: "loading" })
    try {
      setState({ kind: "summary", route: await service.findRoute(r) })
    } catch (e) {
      setState(
        e instanceof NoRouteError
          ? { kind: "no-route" }
          : { kind: "error", retry: () => void find(r) }
      )
    }
  }

  async function start() {
    if (!req) return
    setState({ kind: "loading" })
    try {
      onStartTrip(await service.getDrivingRoute(req), req.from)
    } catch {
      setState({ kind: "error", retry: () => void start() })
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
        <RouteSummary route={state.route} from={req?.from ?? null} arriveBy={req?.arriveBy} onStart={start} />
      )}
      {state.kind === "no-route" && <NoRoute onBack={back} />}
      {state.kind === "error" && <RouteError onRetry={state.retry} />}
    </div>
    </Panel>
  )
}
