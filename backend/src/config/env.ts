import { z } from 'zod'

const schema = z
  .object({
    PORT: z.coerce.number().int().default(3001),
    DATABASE_URL: z.string().min(1),
    FRONTEND_ORIGIN: z.string().default('http://localhost:5173'),
    /** Server-side Google key (Routes API and Places API (New)). Never prefixed with VITE_, never sent to the browser. */
    GOOGLE_MAPS_API_KEY: z.string().trim().min(1, 'is required (add it to backend/.env)'),
    /** Traffic-aware durations cost more per call, so they are off by default. */
    ROUTE_TRAFFIC: z
      .enum(['true', 'false'])
      .default('false')
      .transform((v) => v === 'true'),
  })

const parsed = schema.safeParse(process.env)
if (!parsed.success) {
  console.error('Invalid environment:', z.flattenError(parsed.error).fieldErrors)
  process.exit(1)
}
export const env = parsed.data
