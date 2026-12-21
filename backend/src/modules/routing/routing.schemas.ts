import { z } from 'zod'
import { latLng, routeLeg } from '../../shared/schemas.js'

export { tripRequestSchema as routePreviewRequest } from '../../shared/schemas.js'

/** A route worked out but not saved. The origin is always known: the request's `from`. */
export const routePreview = z.object({
  origin: z.object({ label: z.string(), ...latLng.shape }),
  legs: z.array(routeLeg),
  path: z.array(latLng),
  totalKm: z.number(),
  totalMinutes: z.number(),
  source: z.string(),
})
export type RoutePreview = z.infer<typeof routePreview>
