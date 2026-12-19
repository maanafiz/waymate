import { useState } from "react"
import { ChevronRight, Clock, X } from "lucide-react"
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

const HOURS = Array.from({ length: 12 }, (_, i) => i + 1)
const MINUTES = Array.from({ length: 12 }, (_, i) => i * 5)
const QUICK = [30, 60, 120] // minutes from now

const pad = (n: number) => String(n).padStart(2, "0")

/** "HH:mm" (24 h) into 12 h parts. */
function parts(value: string) {
  const [h, m] = value.split(":").map(Number)
  return { hour: h % 12 || 12, minute: m, pm: h >= 12 }
}

function toValue(hour: number, minute: number, pm: boolean) {
  return `${pad((hour % 12) + (pm ? 12 : 0))}:${pad(minute)}`
}

function label(value: string) {
  const { hour, minute, pm } = parts(value)
  return `${hour}:${pad(minute)} ${pm ? "PM" : "AM"}`
}

/** Round up to the next 5 minutes. */
function inMinutes(min: number) {
  const d = new Date(Date.now() + min * 60000)
  d.setMinutes(Math.ceil(d.getMinutes() / 5) * 5, 0, 0)
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}

const cell =
  "flex h-9 items-center justify-center rounded-lg text-sm font-semibold hover:bg-muted aria-pressed:bg-primary aria-pressed:text-primary-foreground"

/** Time-of-day field with a Waymate-styled picker. value is "HH:mm" or "". */
export function TimePicker({
  value,
  onChange,
  field,
}: {
  value: string
  onChange: (v: string) => void
  field: string
}) {
  const [open, setOpen] = useState(false)
  const cur = value ? parts(value) : null

  function set(next: Partial<{ hour: number; minute: number; pm: boolean }>) {
    const base = cur ?? parts(inMinutes(60))
    const n = { ...base, ...next }
    onChange(toValue(n.hour, n.minute, n.pm))
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverAnchor asChild>
        <div className={cn(field, "relative")}>
          <button
            type="button"
            aria-label="Arrive by"
            aria-haspopup="dialog"
            aria-expanded={open}
            onClick={() => setOpen((o) => !o)}
            className="flex h-full flex-1 items-center gap-3 text-left text-base font-normal"
          >
            <Clock className="size-4 text-primary" />
            <span className={cur ? "" : "text-muted-foreground"}>{value ? label(value) : "Set a time"}</span>
          </button>
          {value ? (
            <button type="button" aria-label="Clear arrive by time" onClick={() => onChange("")}>
              <X className="size-4" />
            </button>
          ) : (
            <ChevronRight className="size-4" aria-hidden />
          )}
        </div>
      </PopoverAnchor>
      <PopoverContent align="start" className="w-(--radix-popover-trigger-width) gap-3 p-3" role="dialog" aria-label="Choose arrival time">
        <div className="flex gap-2">
          {QUICK.map((m) => (
            <button
              key={m}
              type="button"
              className="flex-1 rounded-full border border-amber-300 bg-accent px-2 py-1.5 text-xs font-semibold text-accent-foreground hover:bg-secondary"
              onClick={() => onChange(inMinutes(m))}
            >
              {m < 60 ? `+${m} min` : `+${m / 60} h`}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-[1fr_1fr_auto] gap-2">
          <div className="grid max-h-44 grid-cols-1 gap-1 overflow-y-auto pr-1" role="group" aria-label="Hour">
            {HOURS.map((h) => (
              <button key={h} type="button" className={cell} aria-pressed={cur?.hour === h} onClick={() => set({ hour: h })}>
                {h}
              </button>
            ))}
          </div>
          <div className="grid max-h-44 grid-cols-1 gap-1 overflow-y-auto pr-1" role="group" aria-label="Minute">
            {MINUTES.map((m) => (
              <button key={m} type="button" className={cell} aria-pressed={cur?.minute === m} onClick={() => set({ minute: m })}>
                {pad(m)}
              </button>
            ))}
          </div>
          <div className="flex flex-col gap-1" role="group" aria-label="AM or PM">
            {(["AM", "PM"] as const).map((p) => (
              <button
                key={p}
                type="button"
                className={cn(cell, "px-3")}
                aria-pressed={cur ? cur.pm === (p === "PM") : false}
                onClick={() => set({ pm: p === "PM" })}
              >
                {p}
              </button>
            ))}
          </div>
        </div>
        <Button type="button" className="h-10 rounded-xl" onClick={() => setOpen(false)}>
          Done
        </Button>
      </PopoverContent>
    </Popover>
  )
}
