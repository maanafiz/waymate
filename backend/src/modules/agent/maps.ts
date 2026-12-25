import { UpstreamError } from '../../core/errors.js'
import type { PlaceProvider } from '../../providers/placeProvider.js'
import type { ComputedRoute, RouteProvider } from '../../providers/routeProvider.js'
import type { LatLng } from '../../shared/geo.js'
import type { TripRequest } from '../../shared/schemas.js'
import { Refused } from './refused.js'

/** For one message. A trip with 8 stops needs 11: 9 places, a route to search along and the final route. */
export const MAX_MAP_CALLS = 12

/** The agent's only way to the map service, for one message: every call is counted, and no route is asked for twice. */
export function createMaps(placeProvider: PlaceProvider, routeProvider: RouteProvider, signal: AbortSignal) {
  let calls = 0
  const routes = new Map<string, ComputedRoute>()

  /** Tries once more when that may help, so the AI sees only failures that last. */
  async function ask<T>(call: () => Promise<T>, retry = true): Promise<T> {
    if (++calls > MAX_MAP_CALLS) throw new Refused('No map calls are left for this message. Answer with what you have.')
    try {
      return await call()
    } catch (err) {
      if (!retry || signal.aborted || !(err instanceof UpstreamError && err.retryable)) throw err
      return ask(call, false)
    }
  }

  return {
    source: placeProvider.source,
    search: (text: string, near?: LatLng) => ask(() => placeProvider.searchPlaces({ text, near }, signal)),
    searchAlong: (text: string, path: LatLng[], near: LatLng) => ask(() => placeProvider.searchAlongRoute({ text, path, near }, signal)),
    async route(request: TripRequest): Promise<ComputedRoute> {
      const key = JSON.stringify(request)
      const route = routes.get(key) ?? (await ask(() => routeProvider.computeRoute(request, signal)))
      routes.set(key, route)
      return route
    },
  }
}

export type Maps = ReturnType<typeof createMaps>
