import { env } from '../config/env.js'
import { googleRouteProvider } from './google/googleRouteProvider.js'
import { mockRouteProvider } from './mockRouteProvider.js'

// The one place that knows whether the provider is mock or real.
// When Google is selected a failure never falls back to the mock.
export const routeProvider = env.ROUTE_PROVIDER === 'google' ? googleRouteProvider : mockRouteProvider
