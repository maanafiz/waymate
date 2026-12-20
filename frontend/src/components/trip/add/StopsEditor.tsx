import { ChevronDown, ChevronUp, MapPin, Plus } from "lucide-react"

import { DeleteButton } from "@/components/ui/delete-button"
import { fieldClass, placeInputClass } from "./form-style"
import { PlaceInput, type PlaceValue } from "./PlaceInput"
import type { usePlaces } from "./use-places"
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
        <PlaceInput
          key={stop.id}
          className={fieldClass}
          inputClassName={placeInputClass}
          icon={<MapPin className="size-4 text-brand-amber" />}
          placeholder={`Stop ${i + 1}`}
          ariaLabel={`Stop ${i + 1}`}
          places={places}
          value={stop}
          onChange={(v) =>
            onChange(stops.map((s) => (s.id === stop.id ? { id: s.id, ...v } : s)))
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
      ))}

      <button
        type="button"
        onClick={() => onChange([...stops, { id: newStopId(), text: "" }])}
        className="flex h-14 items-center gap-3 rounded-2xl border-2 border-dashed border-amber-200 bg-accent px-4 type-body font-semibold text-primary"
      >
        <Plus className="size-4" /> Add stop
      </button>
    </>
  )
}
