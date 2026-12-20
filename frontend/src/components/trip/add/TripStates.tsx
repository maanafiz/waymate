import { AlertTriangle, Route } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { StateMessage } from "@/components/shared/StateMessage"

export function RouteLoading() {
  return (
    <div role="status" aria-label="Finding route" className="flex flex-col gap-3">
      {[0, 1, 2].map((i) => (
        <Skeleton key={i} className="h-12 rounded-2xl bg-secondary" />
      ))}
      <p className="text-center type-body text-muted-foreground">Finding your route…</p>
    </div>
  )
}

export function NoRoute({ onBack }: { onBack: () => void }) {
  return (
    <StateMessage
      icon={<Route />}
      title="No route found"
      body="We couldn't find a driving route. Check your destination and stops."
      action={<Button variant="outline" onClick={onBack}>Edit trip</Button>}
    />
  )
}

export function RouteError({ onRetry }: { onRetry: () => void }) {
  return (
    <StateMessage
      icon={<AlertTriangle />}
      title="Something went wrong"
      body="We couldn't reach the route service. Try again."
      action={<Button onClick={onRetry}>Try again</Button>}
    />
  )
}
