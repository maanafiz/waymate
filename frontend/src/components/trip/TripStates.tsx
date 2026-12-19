import { AlertTriangle, Route } from "lucide-react"
import { Button } from "@/components/ui/button"

export function RouteLoading() {
  return (
    <div role="status" aria-label="Finding route" className="flex flex-col gap-3">
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-12 animate-pulse rounded-2xl bg-secondary" />
      ))}
      <p className="text-center text-sm text-muted-foreground">Finding your route…</p>
    </div>
  )
}

function Message({
  icon,
  title,
  body,
  action,
}: {
  icon: React.ReactNode
  title: string
  body: string
  action?: React.ReactNode
}) {
  return (
    <div role="alert" className="flex flex-col items-center gap-2 py-6 text-center">
      <div className="flex size-12 items-center justify-center rounded-full border border-amber-300 bg-accent text-primary">
        {icon}
      </div>
      <p className="text-lg font-bold">{title}</p>
      <p className="text-sm text-muted-foreground">{body}</p>
      {action}
    </div>
  )
}

export const NoRoute = ({ onBack }: { onBack: () => void }) => (
  <Message
    icon={<Route />}
    title="No route found"
    body="We couldn't find a driving route. Check your destination and stops."
    action={<Button variant="outline" onClick={onBack}>Edit trip</Button>}
  />
)

export const RouteError = ({ onRetry }: { onRetry: () => void }) => (
  <Message
    icon={<AlertTriangle />}
    title="Something went wrong"
    body="We couldn't reach the route service. Try again."
    action={<Button onClick={onRetry}>Try again</Button>}
  />
)
