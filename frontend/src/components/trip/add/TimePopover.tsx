import { useState, type ReactElement } from "react"
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover"
import { WheelPicker, WheelPickerWrapper, type WheelPickerOption } from "@/components/ui/wheel-picker"
import { cn } from "@/lib/utils"
import { defaultArriveBy, from12h, pad2, to12h } from "@/lib/format"

const HOURS: WheelPickerOption<number>[] = Array.from({ length: 12 }, (_, i) => ({
  value: i + 1,
  label: String(i + 1),
}))
const MINUTES: WheelPickerOption<number>[] = Array.from({ length: 12 }, (_, i) => ({
  value: i * 5,
  label: pad2(i * 5),
}))
const PERIODS: WheelPickerOption<string>[] = [
  { value: "AM", label: "AM" },
  { value: "PM", label: "PM" },
]

/** The wheel picker that opens from any trigger. value is "HH:mm" or "". */
export function TimePopover({
  value,
  onChange,
  label,
  trigger,
  align = "start",
  contentClassName,
}: {
  value: string
  onChange: (v: string) => void
  /** Names the field, e.g. "Arrive by". */
  label: string
  /** The button that opens the picker; the picker is placed against it. */
  trigger: (state: { open: boolean; toggle: () => void }) => ReactElement
  align?: "start" | "end"
  contentClassName?: string
}) {
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState(value || "")
  const cur = to12h(draft || defaultArriveBy())

  function set(next: Partial<typeof cur>) {
    const n = { ...cur, ...next }
    setDraft(from12h(n.hour, n.minute, n.period))
  }

  function handleOpenChange(next: boolean) {
    if (next) setDraft(value || defaultArriveBy()) // wheels start from the saved time
    setOpen(next) // closing any other way cancels: draft is dropped
  }

  function done() {
    onChange(draft || defaultArriveBy())
    setOpen(false)
  }

  function clear() {
    onChange("")
    setOpen(false)
  }

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverAnchor asChild>{trigger({ open, toggle: () => handleOpenChange(!open) })}</PopoverAnchor>
      <PopoverContent
        align={align}
        role="dialog"
        aria-label={`Choose ${label.toLowerCase()} time`}
        className={cn("p-2", contentClassName)}
      >
        <WheelPickerWrapper>
          <WheelPicker options={HOURS} value={cur.hour} onValueChange={(hour) => set({ hour })} infinite />
          <WheelPicker options={MINUTES} value={cur.minute} onValueChange={(minute) => set({ minute })} infinite />
          <WheelPicker options={PERIODS} value={cur.period} onValueChange={(period) => set({ period })} />
        </WheelPickerWrapper>
        <div className="flex items-center justify-between px-1 pt-1">
          {value ? (
            <button type="button" onClick={clear} className="type-body text-muted-foreground hover:text-foreground">
              Clear
            </button>
          ) : (
            <span />
          )}
          <button type="button" onClick={done} className="type-body font-medium text-primary">
            Done
          </button>
        </div>
      </PopoverContent>
    </Popover>
  )
}
