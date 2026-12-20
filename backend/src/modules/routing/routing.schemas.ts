import { z } from 'zod'
import { latLng, routeStepSchema } from '../../shared/schemas.js'

export { tripRequestSchema as routePreviewRequest } from '../../shared/schemas.js'

/** One leg of a previewed route: the drive to `stop`. */
const previewLeg = z.object({
  label: z.string(),
  distanceKm: z.number(),
  minutes: z.number(),
  stop: latLng.extend({ label: z.string() }),
  steps: z.array(routeStepSchema),
})

export const routePreview = z.object({
  origin: z.object({
    label: z.string().nullable(),
    lat: z.number().nullable(),
    lng: z.number().nullable(),
  }),
  legs: z.array(previewLeg),
  path: z.array(latLng),
  totalKm: z.number(),
  totalMinutes: z.number(),
  source: z.string(),
})
