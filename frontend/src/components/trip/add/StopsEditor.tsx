import { ChevronDown, ChevronUp } from "lucide-react"

import { MinutesStepper } from "@/components/shared/MinutesStepper"
import { DeleteButton } from "@/components/ui/delete-button"
import { rowFieldClass, rowInputClass } from "./form-style"
import { PlaceInput, type PlaceValue } from "./PlaceInput"
import type { usePlaces } from "./use-places"
import { TimelineRow } from "./TimelineRow"
import type { StopItem } from "./use-trip-draft"

const moveButton =
  "flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-secondary disabled:pointer-events-none disabled:opacity-30"

/** The list of stops between From and To: add, reorder, remove. */
export function StopsEditor({
  places,
  stops,
  onChange,
  newStopId,
  pickError,
}: {
  places: ReturnType<typeof usePlaces>
  stops: StopItem[]
  onChange: (stops: StopItem[]) => void
  newStopId: () => number
  pickError: (place: PlaceValue, key: string) => string | undefined
}) {
  function move(i: number, dir: -1 | 1) {
    const j = i + dir
    if (j < 0 || j >= stops.length) return
    const next = [...stops]
    ;[next[i], next[j]] = [next[j], next[i]]
    onChange(next)
  }

  return (
    <>
      {stops.map((stop, i) => (
        <TimelineRow key={stop.id}>
        <div className="flex flex-col gap-1">
        <PlaceInput
          className={rowFieldClass}
          inputClassName={rowInputClass}
          icon={null}
          placeholder="Search stop"
          ariaLabel={`Stop ${i + 1}`}
          places={places}
          value={stop}
          onChange={(v) =>
            onChange(stops.map((s) => (s.id === stop.id ? { id: s.id, minutes: s.minutes, ...v } : s)))
          }
          error={pickError(stop, `stops.${i}`)}
          trailing={
            <>
              {stops.length > 1 && (
                <div className="flex flex-col">
                  {([-1, 1] as const).map((dir) => {
                    const atEdge = dir === -1 ? i === 0 : i === stops.length - 1
                    return (
                      <button
                        key={dir}
                        type="button"
                        className={moveButton}
                        disabled={atEdge}
                        onClick={() => move(i, dir)}
                      >
                        {dir === -1 ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
                      </button>
                    )
                  })}
                </div>
              )}
              <DeleteButton
                size="icon-round"
                icon="x"
                aria-label={`Remove stop ${i + 1}`}
                onClick={() => onChange(stops.filter((s) => s.id !== stop.id))}
              />
            </>
          }
        />
          <div className="flex items-center justify-between">
            <span className="type-meta text-muted-foreground">Time at stop {i + 1}</span>
            <MinutesStepper
              name={`stop ${i + 1}`}
              value={stop.minutes}
              onChange={(minutes) => onChange(stops.map((s) => (s.id === stop.id ? { ...s, minutes } : s)))}
            />
          </div>
        </div>
        </TimelineRow>
      ))}

      <TimelineRow add>
        <button
          type="button"
          onClick={() => onChange([...stops, { id: newStopId(), text: "" }])}
          className="flex min-h-10 w-full items-center text-left type-body font-semibold text-primary"
        >
          Add stop
        </button>
      </TimelineRow>
    </>
  )
}
