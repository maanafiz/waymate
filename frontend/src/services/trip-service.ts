import type { Route } from "@/domain/route"
import type { RouteResult, Trip, TripRequest, TripStatus } from "@/domain/trip"

/** What the app needs from the backend: routes, and saving and reading trips. */
export interface TripPage {
  trips: Trip[]
  /** Opaque cursor for the next page, or null at the end. */
  nextCursor: string | null
}

/** A trip that exists on the server: its id and the id of each leg, in route order. */
export interface SavedTrip {
  id: string
  legIds: string[]
}

export interface StartTripInput {
  /** A new uuid per trip, reused on every retry so a repeated call never makes a second trip. */
  clientRequestId: string
  /** The trip Mate planned in a chat: it becomes this trip instead of a new one. */
  tripId?: string
  request: TripRequest
  /** The route on screen; the real service ignores it and routes again from `request`. */
  route: Route
  name: string
  /** ISO date and "HH:mm", local time. */
  date: string
  departedAt: string
}

export interface TripService {
  findRoute(req: TripRequest): Promise<RouteResult>
  /** Full route (path and steps) used to start driving. Saves nothing. */
  getDrivingRoute(req: TripRequest): Promise<Route>
  /** Newest first. Pass the previous page's nextCursor to continue. */
  listTrips(opts: { cursor?: string | null; limit: number }): Promise<TripPage>
  /** Called when a drive starts. Safe to call again with the same clientRequestId. */
  startTrip(input: StartTripInput): Promise<SavedTrip>
  /** Called when the driver reaches a stop (or the destination). */
  markArrived(tripId: string, legId: string): Promise<void>
  /** Called when the drive ends: completed on arrival, cancelled when ended early. */
  endTrip(tripId: string, status: TripStatus): Promise<void>
  /** Store a new route for a saved trip (a reroute) and return it. */
  rerouteTrip(tripId: string, req: TripRequest): Promise<{ route: Route; trip: SavedTrip }>
  deleteTrip(id: string): Promise<void>
  /** Used by Undo after a delete. */
  restoreTrip(id: string): Promise<void>
  /** Deletes every trip and chat of this person for good. */
  deleteMyData(): Promise<void>
}
