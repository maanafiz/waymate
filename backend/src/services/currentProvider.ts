import { googleRouteProvider } from './google/googleRouteProvider.js'

// The one place that picks the route provider. Google is the only one; a failure is reported, never faked.
export const routeProvider = googleRouteProvider
