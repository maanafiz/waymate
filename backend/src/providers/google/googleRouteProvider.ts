import { NoRouteError, UpstreamError } from '../../core/errors.js'
import type { Place, TripRequest } from '../../shared/schemas.js'
import type { ComputedRoute, RouteProvider } from '../routeProvider.js'
import { postJson } from './http.js'
import { googleResponse, mapRoute } from './routeMapping.js'

const URL = 'https://routes.googleapis.com/directions/v2:computeRoutes'
// Only the fields we map: keeps responses small and cheap.
const FIELD_MASK = [
  'routes.polyline.encodedPolyline',
  'routes.legs.distanceMeters',
  'routes.legs.duration',
  'routes.legs.steps.distanceMeters',
  'routes.legs.steps.staticDuration',
  'routes.legs.steps.polyline.encodedPolyline',
  'routes.legs.steps.navigationInstruction',
].join(',')

const waypoint = (p: Place) => ({ location: { latLng: { latitude: p.lat, longitude: p.lng } } })
const round1 = (n: number) => Math.round(n * 10) / 10

/** Google Routes API behind the RouteProvider adapter. `traffic` turns on traffic-aware (pricier) durations. */
export const createGoogleRouteProvider = ({ apiKey, traffic }: { apiKey: string; traffic: boolean }): RouteProvider => ({
  async computeRoute(req: TripRequest, signal?: AbortSignal): Promise<ComputedRoute> {
    const body = {
      origin: waypoint(req.from),
      destination: waypoint(req.to),
      intermediates: req.stops.map(waypoint),
      travelMode: 'DRIVE',
      routingPreference: traffic ? 'TRAFFIC_AWARE' : 'TRAFFIC_UNAWARE',
      polylineEncoding: 'ENCODED_POLYLINE',
      languageCode: 'en-CA',
      units: 'METRIC',
    }
    const raw = await postJson(URL, apiKey, { 'X-Goog-FieldMask': FIELD_MASK }, body, signal)
    const parsed = googleResponse.safeParse(raw)
    if (!parsed.success) {
      console.error(JSON.stringify({ upstream: 'google-routes', problem: 'unexpected response shape' }))
      throw new UpstreamError(502, 'PROVIDER_BAD_RESPONSE', false)
    }
    const route = parsed.data.routes[0]
    if (!route) throw new NoRouteError()

    const places = [...req.stops, req.to]
    if (route.legs.length !== places.length) {
      throw new UpstreamError(502, 'PROVIDER_BAD_RESPONSE', false)
    }
    const { path, legs } = mapRoute(route, places.map((p) => p.label))

    return {
      origin: { label: req.from.label, lat: req.from.lat, lng: req.from.lng },
      // Stop positions are the ones the client sent.
      stops: places.map((p, i) => ({
        label: p.label,
        lat: p.lat,
        lng: p.lng,
        legKm: legs[i].distanceKm,
        legMinutes: legs[i].minutes,
        steps: legs[i].steps,
      })),
      path,
      totalKm: round1(legs.reduce((s, l) => s + l.distanceKm, 0)),
      totalMinutes: legs.reduce((s, l) => s + l.minutes, 0),
      source: 'google',
    }
  },
})
