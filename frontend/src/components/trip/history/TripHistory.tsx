import { useState } from "react"
import { AlertTriangle, History, Route } from "lucide-react"
import { toast } from "sonner"
import { ApiError } from "@/api/client"
import type { Trip } from "@/domain/trip"
import type { TripService } from "@/services/trip-service"
import { Button } from "@/components/ui/button"
import { DeleteButton } from "@/components/ui/delete-button"
import { ConfirmDialog } from "@/components/shared/ConfirmDialog"
import { Empty, EmptyDescription, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Skeleton } from "@/components/ui/skeleton"
import { Panel } from "@/components/shared/Panel"
import { StateMessage } from "@/components/shared/StateMessage"
import { fmtDate } from "@/lib/format"
import { TripDetail } from "./TripDetail"
import { TripList } from "./TripList"
import { useSentinel } from "./use-sentinel"
import { useTripHistory } from "./use-trip-history"

export function TripHistory({
  service,
  onSelect,
  onRepeat,
  onDataDeleted,
  onClose,
}: {
  service: TripService
  /** Called when a trip is opened (the trip) or left (null). */
  onSelect?: (trip: Trip | null) => void
  /** Plan the same trip again and start it. */
  onRepeat: (trip: Trip) => Promise<void>
  /** Called after "Delete my data", so the app can drop what it still holds of it. */
  onDataDeleted: () => void
  onClose: () => void
}) {
  const history = useTripHistory(service)
  const [selected, setSelected] = useState<Trip | null>(null)

  function select(trip: Trip | null) {
    setSelected(trip)
    onSelect?.(trip)
  }

  async function restore(trip: Trip) {
    try {
      await history.restore(trip)
    } catch {
      toast.error(`Couldn't restore ${trip.name}. Try again.`)
    }
  }

  async function remove(trip: Trip) {
    try {
      await history.remove(trip)
    } catch {
      toast.error(`Couldn't delete ${trip.name}. Try again.`)
      return
    }
    select(null)
    toast(`Deleted ${trip.name}`, {
      duration: 5000,
      action: { label: "Undo", onClick: () => restore(trip) },
    })
  }

  async function deleteMyData() {
    try {
      await service.deleteMyData()
    } catch (e) {
      const off = e instanceof ApiError && e.code === "DELETE_ALL_DISABLED"
      toast.error(off ? e.message : "Couldn't delete your data. Try again.")
      return
    }
    onDataDeleted()
    void history.retry()
    toast("Your trips and chats were deleted")
  }

  const listShown = !selected && history.status === "ready" && history.trips.length > 0
  const sentinelRef = useSentinel<HTMLLIElement>(
    history.loadMore,
    listShown && history.more !== "failed",
  )

  return (
    <Panel
      side="left"
      icon={<History className="size-4" />}
      title={selected ? `Trip on ${fmtDate(selected.date, { weekday: true })}` : "Trip History"}
      onClose={onClose}
      onBack={selected ? () => select(null) : undefined}
      backLabel="Back to all trips"
    >
      <div className="flex flex-col gap-4 p-4">
        {selected ? (
          <TripDetail trip={selected} onDelete={remove} onRepeat={onRepeat} />
        ) : history.status === "error" ? (
          <StateMessage
            icon={<AlertTriangle />}
            title="Couldn't load your trips"
            body="Check your connection and try again."
            action={<Button onClick={history.retry}>Try again</Button>}
          />
        ) : history.status === "loading" ? (
          <div role="status" aria-label="Loading trips" className="flex flex-col gap-3">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-[4.5rem] rounded-2xl bg-secondary" />
            ))}
          </div>
        ) : history.trips.length === 0 ? (
          <Empty className="py-10">
            <EmptyMedia className="size-14">
              <Route />
            </EmptyMedia>
            <EmptyTitle>No trips yet</EmptyTitle>
            <EmptyDescription>Trips you start will appear here.</EmptyDescription>
          </Empty>
        ) : (
          <TripList
            trips={history.trips}
            more={history.more}
            hasMore={history.hasMore}
            sentinelRef={sentinelRef}
            onOpen={select}
            onDelete={remove}
            onLoadMore={history.loadMore}
          />
        )}
        {/* Shown with no trips too: there can still be chats to delete. */}
        {!selected && history.status === "ready" && (
          <ConfirmDialog
            trigger={<DeleteButton size="lg" label="Delete my data" className="w-full rounded-xl" />}
            title="Delete all your data?"
            description="This permanently deletes all your trips and chats. It cannot be undone."
            confirmLabel="Delete everything"
            onConfirm={() => void deleteMyData()}
          />
        )}
      </div>
    </Panel>
  )
}
