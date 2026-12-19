import { useState } from "react"
import { Route } from "lucide-react"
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
  gpsBlocked,
  focusFrom,
}: {
  service: TripService
  onClose: () => void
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

  const back = () => setState({ kind: "form" })

  return (
    <Panel
      icon={<Route className="size-4" />}
      title="Add Trip"
      subtitle="Plan your route and stops"
      onClose={onClose}
    >
      <div className="flex flex-col gap-4 p-4">
      {state.kind === "form" && <AddTripForm onSubmit={find} gpsBlocked={gpsBlocked} focusFrom={focusFrom} />}
      {state.kind === "loading" && <RouteLoading />}
      {state.kind === "summary" && (
        <RouteSummary route={state.route} arriveBy={req?.arriveBy} onChange={back} />
      )}
      {state.kind === "no-route" && <NoRoute onBack={back} />}
      {state.kind === "error" && <RouteError onRetry={() => req && find(req)} />}
    </div>
    </Panel>
  )
}
