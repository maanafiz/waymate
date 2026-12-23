import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type UniqueIdentifier,
} from "@dnd-kit/core"
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import { GripVertical } from "lucide-react"

import { DeleteButton } from "@/components/ui/delete-button"
import { cn } from "@/lib/utils"
import { rowFieldClass, rowInputClass } from "./form-style"
import { PlaceInput, type PlaceValue } from "./PlaceInput"
import { StayTimePill } from "./StayTimePill"
import { TimelineRow } from "./TimelineRow"
import type { usePlaces } from "./use-places"
import type { StopItem } from "./use-trip-draft"

type Places = ReturnType<typeof usePlaces>

/** The list of stops between From and To: add, drag to reorder, remove. */
export function StopsEditor({
  places,
  stops,
  onChange,
  newStopId,
  pickError,
}: {
  places: Places
  stops: StopItem[]
  onChange: (stops: StopItem[]) => void
  newStopId: () => number
  pickError: (place: PlaceValue, key: string) => string | undefined
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  // Strings, because dnd-kit treats the number 0 as "nothing".
  const ids = stops.map((s) => String(s.id))
  const position = (id: UniqueIdentifier) => ids.indexOf(String(id)) + 1

  const announcements: Announcements = {
    onDragStart: ({ active }) => `Picked up stop ${position(active.id)}.`,
    onDragOver: ({ over }) => (over ? `Moved to position ${position(over.id)}.` : undefined),
    onDragEnd: ({ over }) => (over ? `Dropped at position ${position(over.id)}.` : "Dropped."),
    onDragCancel: () => "Reordering cancelled.",
  }

  function onDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return
    onChange(arrayMove(stops, position(active.id) - 1, position(over.id) - 1))
  }

  return (
    <>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={onDragEnd}
        accessibility={{ announcements }}
      >
        <SortableContext items={ids} strategy={verticalListSortingStrategy}>
          {stops.map((stop, i) => (
            <StopRow
              key={stop.id}
              stop={stop}
              index={i}
              canReorder={stops.length > 1}
              places={places}
              error={pickError(stop, `stops.${i}`)}
              onChange={(next) => onChange(stops.map((s) => (s.id === stop.id ? next : s)))}
              onRemove={() => onChange(stops.filter((s) => s.id !== stop.id))}
            />
          ))}
        </SortableContext>
      </DndContext>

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

function StopRow({
  stop,
  index,
  canReorder,
  places,
  error,
  onChange,
  onRemove,
}: {
  stop: StopItem
  index: number
  canReorder: boolean
  places: Places
  error?: string
  onChange: (stop: StopItem) => void
  onRemove: () => void
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({ id: String(stop.id) })
  const n = index + 1

  return (
    <TimelineRow
      ref={setNodeRef}
      // Up and down only.
      style={{ transform: CSS.Translate.toString(transform && { ...transform, x: 0 }), transition }}
      className={cn(isDragging && "z-10")}
    >
      <div className={cn(isDragging && "rounded-xl bg-white shadow-lg")}>
        <PlaceInput
          className={rowFieldClass}
          inputClassName={rowInputClass}
          icon={null}
          placeholder="Search stop"
          ariaLabel={`Stop ${n}`}
          places={places}
          value={stop}
          onChange={(v) => onChange({ id: stop.id, minutes: stop.minutes, ...v })}
          error={error}
          trailing={
            <div className="flex shrink-0 items-center gap-0.5">
              <StayTimePill
                name={`stop ${n}`}
                value={stop.minutes}
                onChange={(minutes) => onChange({ ...stop, minutes })}
              />
              {canReorder && (
                <button
                  type="button"
                  ref={setActivatorNodeRef}
                  className="flex h-8 w-7 cursor-grab touch-none items-center justify-center rounded-md text-muted-foreground hover:bg-secondary active:cursor-grabbing"
                  {...attributes}
                  {...listeners}
                  aria-label={`Reorder stop ${n}`}
                >
                  <GripVertical className="size-4" />
                </button>
              )}
              <DeleteButton
                size="icon-round"
                icon="x"
                className="bg-transparent text-muted-foreground"
                aria-label={`Remove stop ${n}`}
                onClick={onRemove}
              />
            </div>
          }
        />
      </div>
    </TimelineRow>
  )
}
