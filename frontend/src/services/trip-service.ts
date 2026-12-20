import type { Route } from "@/domain/route"
import type { RouteResult, Trip, TripRequest } from "@/domain/trip"

/** Backend contract. The real implementation replaces the mock. */
export interface TripPage {
  trips: Trip[]
  /** Opaque cursor for the next page, or null at the end. */
  nextCursor: string | null
}

export interface TripService {
  findRoute(req: TripRequest): Promise<RouteResult>
  /** Full route (path and steps) used to start driving. */
  getDrivingRoute(req: TripRequest): Promise<Route>
  /** Newest first. Pass the previous page's nextCursor to continue. */
  listTrips(opts: { cursor?: string | null; limit: number }): Promise<TripPage>
  /** Called when a trip ends, finished or not. */
  saveTrip(trip: Trip): Promise<void>
  deleteTrip(id: string): Promise<void>
  /** Used by Undo after a delete. */
  restoreTrip(trip: Trip): Promise<void>
}
