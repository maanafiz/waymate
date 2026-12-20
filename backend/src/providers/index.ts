import { googlePlaceProvider } from './google/googlePlaceProvider.js'
import { googleRouteProvider } from './google/googleRouteProvider.js'

// The one place that picks the providers. Google is the only one; a failure is reported, never faked.
export const routeProvider = googleRouteProvider
export const placeProvider = googlePlaceProvider
