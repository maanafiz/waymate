// Geocoding API, reverse direction: the street address at a position.
import { z } from 'zod'
import type { Logger } from '../../core/logger.js'
import type { LatLng } from '../../shared/geo.js'

const URL = 'https://maps.googleapis.com/maps/api/geocode/json'
/** A name is a nicety: a turn waits no longer than this for it, and does not retry. */
const TIMEOUT_MS = 2000

const geocodeResponse = z.object({
  status: z.string(),
  results: z
    .array(
      z.object({
        formatted_address: z.string(),
        address_components: z.array(z.object({ short_name: z.string(), types: z.array(z.string()) })),
      }),
    )
    .default([]),
})

/** "48 Kenmount Rd" from the first result with a street, else the first full address. Same rule as the browser's lookup. */
export function shortAddress(results: z.infer<typeof geocodeResponse>['results']): string | null {
  for (const r of results) {
    const part = (type: string) => r.address_components.find((c) => c.types.includes(type))?.short_name
    const route = part('route')
    if (route) return [part('street_number'), route].filter(Boolean).join(' ')
  }
  return results[0]?.formatted_address || null
}

/** Never throws. This API takes the key in the query string, so the URL and error objects are never logged. */
export async function googleAddressAt({
  position,
  apiKey,
  log,
  signal,
}: {
  position: LatLng
  apiKey: string
  log: Logger
  signal?: AbortSignal
}): Promise<string | null> {
  const warn = (detail: object) => log.warn({ upstream: 'google-geocoding', ...detail }, 'Address lookup failed')
  const timeout = AbortSignal.timeout(TIMEOUT_MS)
  try {
    const query = new URLSearchParams({ latlng: `${position.lat},${position.lng}`, language: 'en-CA', key: apiKey })
    const res = await fetch(`${URL}?${query}`, { signal: signal ? AbortSignal.any([signal, timeout]) : timeout })
    if (!res.ok) {
      warn({ status: res.status })
      return null
    }
    const body = geocodeResponse.safeParse(await res.json())
    if (!body.success) {
      warn({ reason: 'unexpected response shape' })
      return null
    }
    // REQUEST_DENIED means the Geocoding API is not enabled or not allowed on the key.
    if (body.data.status !== 'OK' && body.data.status !== 'ZERO_RESULTS') warn({ geocodeStatus: body.data.status })
    return shortAddress(body.data.results)
  } catch (err) {
    warn({ error: (err as Error).name })
    return null
  }
}
