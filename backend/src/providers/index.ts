import type { Config } from '../core/config/env.js'
import type { Logger } from '../core/logger.js'
import { createGooglePlaceProvider } from './google/googlePlaceProvider.js'
import { createGoogleRouteProvider } from './google/googleRouteProvider.js'
import type { PlaceProvider } from './placeProvider.js'
import type { RouteProvider } from './routeProvider.js'

export type Providers = { routeProvider: RouteProvider; placeProvider: PlaceProvider }

// The one place that picks the providers. Google is the only one; a failure is reported, never faked.
export function createProviders(config: Pick<Config, 'GOOGLE_MAPS_API_KEY' | 'ROUTE_TRAFFIC'>, log: Logger): Providers {
  return {
    routeProvider: createGoogleRouteProvider({
      apiKey: config.GOOGLE_MAPS_API_KEY,
      traffic: config.ROUTE_TRAFFIC,
      log: log.child({ provider: 'google-routes' }),
    }),
    placeProvider: createGooglePlaceProvider({
      apiKey: config.GOOGLE_MAPS_API_KEY,
      log: log.child({ provider: 'google-places' }),
    }),
  }
}
