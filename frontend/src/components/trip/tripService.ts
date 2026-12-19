import type { RouteResult, Trip, TripRequest } from "./types"

/** Backend contract. The real implementation replaces the mock. */
export interface TripService {
  findRoute(req: TripRequest): Promise<RouteResult>
  listTrips(): Promise<Trip[]>
  /** Called when a trip ends, finished or not. */
  saveTrip(trip: Trip): Promise<void>
  deleteTrip(id: string): Promise<void>
  /** Used by Undo after a delete. */
  restoreTrip(trip: Trip): Promise<void>
}
