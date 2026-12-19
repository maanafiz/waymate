import { useState } from "react"
import { Route as RouteIcon } from "lucide-react"
import type { Route } from "@/lib/route"
import { NoRouteError, type RouteResult, type TripRequest } from "./types"
import type { TripService } from "./tripService"
import { Panel } from "@/components/panel/Panel"
import { AddTripForm } from "./AddTripForm"
import { RouteSummary } from "./RouteSummary"
import { NoRoute, RouteError, RouteLoading } from "./TripStates"

type State =
  | { kind: "form" }
  | { kind: "loading" }
  | { kind: "summary"; route: RouteResult }
  | { kind: "no-route" }
  | { kind: "error" }

export function AddTripPanel({
  service,
  onClose,
  onStartTrip,
  gpsBlocked,
  focusFrom,
}: {
  service: TripService
  onClose: () => void
  onStartTrip: (route: Route) => void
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
      setState({ kind: e instanceof NoRouteError ? "no-route" : "error" })
    }
  }

  async function start() {
    if (!req) return
    setState({ kind: "loading" })
    try {
      onStartTrip(await service.getDrivingRoute(req))
    } catch {
      setState({ kind: "error" })
    }
  }

  const back = () => setState({ kind: "form" })

  return (
    <Panel
      icon={<RouteIcon className="size-4" />}
      title="Add Trip"
      onClose={onClose}
    >
      <div className="flex flex-col gap-4 p-4">
      {/* Stays mounted (just hidden) so typed values survive Change / Edit trip / errors */}
      <div hidden={state.kind !== "form"}>
        <AddTripForm onSubmit={find} gpsBlocked={gpsBlocked} focusFrom={focusFrom} />
      </div>
      {state.kind === "loading" && <RouteLoading />}
      {state.kind === "summary" && (
        <RouteSummary route={state.route} arriveBy={req?.arriveBy} onChange={back} onStart={start} />
      )}
      {state.kind === "no-route" && <NoRoute onBack={back} />}
      {state.kind === "error" && <RouteError onRetry={() => req && find(req)} />}
    </div>
    </Panel>
  )
}
