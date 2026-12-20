import type { LatLng } from '../lib/polyline.js'
import type { TripRequest } from '../schemas/common.js'
import {
  NoRouteError,
  type ComputedRoute,
  type ComputedStop,
  type RouteProvider,
} from './routeProvider.js'

// MOCK: no real routing yet. Places get made-up coordinates around St. John's
// and the path is a straight line between them. Type "nowhere" as the
// destination for "no route" and "error" for a provider failure.

const CENTER: LatLng = { lat: 47.5615, lng: -52.7126 }
const round5 = (n: number) => Math.round(n * 1e5) / 1e5
const round1 = (n: number) => Math.round(n * 10) / 10

function hash(text: string) {
  let h = 2166136261
  for (const c of text.toLowerCase()) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  return h >>> 0
}

function coordsFor(label: string): LatLng {
  const h = hash(label)
  return {
    lat: round5(CENTER.lat + (((h % 1000) / 1000) - 0.5) * 0.08),
    lng: round5(CENTER.lng + ((((h >>> 10) % 1000) / 1000) - 0.5) * 0.12),
  }
}

function km(a: LatLng, b: LatLng) {
  const rad = (d: number) => (d * Math.PI) / 180
  const dLat = rad(b.lat - a.lat)
  const dLng = rad(b.lng - a.lng)
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 6371 * 2 * Math.asin(Math.sqrt(h)) * 1.3 // x1.3: roads are not straight lines
}

export const mockRouteProvider: RouteProvider = {
  async computeRoute(req: TripRequest): Promise<ComputedRoute> {
    const to = req.to.trim().toLowerCase()
    if (to === 'error') throw new Error('Mock provider failure')
    if (to === 'nowhere') throw new NoRouteError()

    const start = req.from === null ? CENTER : coordsFor(req.from)
    const labels = [...req.stops, req.to]
    const path: LatLng[] = [start]
    const stops: ComputedStop[] = []
    let prev = start

    labels.forEach((label) => {
      const point = coordsFor(label)
      const legKm = round1(km(prev, point))
      const legMinutes = Math.max(1, Math.round((legKm / 40) * 60))
      const startIndex = path.length - 1
      for (let s = 1; s <= 4; s++) {
        const t = s / 4
        path.push({
          lat: round5(prev.lat + (point.lat - prev.lat) * t),
          lng: round5(prev.lng + (point.lng - prev.lng) * t),
        })
      }
      stops.push({
        label,
        ...point,
        legKm,
        legMinutes,
        steps: [
          {
            instruction: `Head toward ${label}`,
            maneuver: 'straight',
            distanceM: Math.round(legKm * 1000),
            minutes: legMinutes,
            pathIndex: startIndex,
          },
          { instruction: `Arrive at ${label}`, maneuver: 'arrive', distanceM: 0, minutes: 0, pathIndex: path.length - 1 },
        ],
      })
      prev = point
    })

    return {
      origin:
        req.from === null
          ? { label: null, lat: null, lng: null }
          : { label: req.from, ...start },
      stops,
      path,
      totalKm: round1(stops.reduce((s, x) => s + x.legKm, 0)),
      totalMinutes: stops.reduce((s, x) => s + x.legMinutes, 0),
      source: 'mock',
    }
  },
}
