import { useState } from "react"
import { Clock } from "lucide-react"
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover"
import { WheelPicker, WheelPickerWrapper, type WheelPickerOption } from "@/components/wheel-picker"
import { cn } from "@/lib/utils"

const pad = (n: number) => String(n).padStart(2, "0")

const HOURS: WheelPickerOption<number>[] = Array.from({ length: 12 }, (_, i) => ({
  value: i + 1,
  label: String(i + 1),
}))
const MINUTES: WheelPickerOption<number>[] = Array.from({ length: 12 }, (_, i) => ({
  value: i * 5,
  label: pad(i * 5),
}))
const PERIODS: WheelPickerOption<string>[] = [
  { value: "AM", label: "AM" },
  { value: "PM", label: "PM" },
]

/** "HH:mm" (24 h) into 12 h parts. */
function parts(value: string) {
  const [h, m] = value.split(":").map(Number)
  return { hour: h % 12 || 12, minute: m, period: h >= 12 ? "PM" : "AM" }
}

function toValue(hour: number, minute: number, period: string) {
  return `${pad((hour % 12) + (period === "PM" ? 12 : 0))}:${pad(minute)}`
}

function label(value: string) {
  const { hour, minute, period } = parts(value)
  return `${hour}:${pad(minute)} ${period}`
}

/** One hour from now, rounded up to the next 5 minutes. */
function defaultTime() {
  const d = new Date(Date.now() + 60 * 60000)
  d.setMinutes(Math.ceil(d.getMinutes() / 5) * 5, 0, 0)
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** Time-of-day field with a wheel picker. value is "HH:mm" or "". */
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
  const [draft, setDraft] = useState(value || "")
  const cur = parts(draft || defaultTime())

  function set(next: Partial<typeof cur>) {
    const n = { ...cur, ...next }
    setDraft(toValue(n.hour, n.minute, n.period))
  }

  function handleOpenChange(next: boolean) {
    if (next) setDraft(value || defaultTime()) // wheels start from the saved time
    setOpen(next) // closing any other way cancels: draft is dropped
  }

  function done() {
    onChange(draft || defaultTime())
    setOpen(false)
  }

  function clear() {
    onChange("")
    setOpen(false)
  }

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverAnchor asChild>
        <div className={cn(field, "relative")}>
          <button
            type="button"
            aria-label="Arrive by"
            aria-haspopup="dialog"
            aria-expanded={open}
            onClick={() => handleOpenChange(!open)}
            className="flex h-full flex-1 items-center gap-3 text-left text-base font-normal"
          >
            <Clock className="size-4 text-primary" />
            <span className={value ? "" : "text-muted-foreground"}>{value ? label(value) : "Set a time"}</span>
          </button>
        </div>
      </PopoverAnchor>
      <PopoverContent
        align="start"
        role="dialog"
        aria-label="Choose arrival time"
        className="w-(--radix-popover-trigger-width) p-2"
      >
        <WheelPickerWrapper>
          <WheelPicker options={HOURS} value={cur.hour} onValueChange={(hour) => set({ hour })} infinite />
          <WheelPicker options={MINUTES} value={cur.minute} onValueChange={(minute) => set({ minute })} infinite />
          <WheelPicker options={PERIODS} value={cur.period} onValueChange={(period) => set({ period })} />
        </WheelPickerWrapper>
        <div className="flex items-center justify-between px-1 pt-1">
          {value ? (
            <button type="button" onClick={clear} className="text-sm text-muted-foreground hover:text-foreground">
              Clear
            </button>
          ) : (
            <span />
          )}
          <button type="button" onClick={done} className="text-sm font-medium text-primary">
            Done
          </button>
        </div>
      </PopoverContent>
    </Popover>
  )
}
