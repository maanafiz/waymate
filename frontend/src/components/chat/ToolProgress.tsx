import { CheckIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"

/** How a status reads once its step is over. */
const DONE = new Map([
  ["Searching for places…", "Searched for places"],
  ["Working out the trip…", "Worked out the trip"],
  ["Checking the trip…", "Checked the trip"],
])

/**
 * What Mate is doing: finished steps ticked, the current one spinning, and Stop.
 * Once the reply is being written there is nothing to list, only Stop.
 */
export function ToolProgress({ steps, streaming, onStop }: { steps: string[]; streaming: boolean; onStop: () => void }) {
  const shown = steps.length > 0 ? steps : streaming ? [] : ["Thinking…"]
  return (
    <div className="flex flex-col items-start gap-1.5">
      {shown.length > 0 && (
        <ul className="w-fit space-y-1 rounded-2xl bg-background px-3 py-2 ring-1 ring-border">
          {shown.map((step, i) => {
            const current = i === shown.length - 1
            return (
              <li key={i} className="flex items-center gap-2 type-body text-muted-foreground">
                {current ? <Spinner className="text-primary" /> : <CheckIcon className="size-4 text-primary" />}
                {current ? step : (DONE.get(step) ?? step.replace(/…$/, ""))}
              </li>
            )
          })}
        </ul>
      )}
      <Button type="button" variant="outline" size="sm" onClick={onStop}>
        Stop
      </Button>
    </div>
  )
}
