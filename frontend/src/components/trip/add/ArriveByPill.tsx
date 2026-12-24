import { Clock } from "lucide-react"

import { fmtClock12 } from "@/lib/format"
import { cn } from "@/lib/utils"
import { TimePopover } from "./TimePopover"

/** "Arrive by" beside the destination. Unset means leave now. value is "HH:mm" or "". */
export function ArriveByPill({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const time = value ? fmtClock12(value) : null
  return (
    <TimePopover
      value={value}
      onChange={onChange}
      label="Arrive by"
      align="end"
      contentClassName="w-64"
      trigger={({ open, toggle }) => (
        <button
          type="button"
          aria-label={`Arrive by: ${time ?? "not set, leave now"}`}
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={toggle}
          className={cn(
            "flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-border bg-card px-2.5 type-meta",
            time ? "font-semibold text-primary" : "font-medium text-muted-foreground",
          )}
        >
          <Clock className="size-3.5" />
          {time ? `by ${time}` : "Arrive by"}
        </button>
      )}
    />
  )
}
