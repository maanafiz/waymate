import { z } from 'zod'

const schema = z
  .object({
    PORT: z.coerce.number().int().default(3001),
    DATABASE_URL: z.string().min(1),
    FRONTEND_ORIGIN: z.string().default('http://localhost:5173'),
    /** Which implementation sits behind RouteProvider. Mock is the offline default. */
    ROUTE_PROVIDER: z.enum(['mock', 'google']).default('mock'),
    /** Server-side Google key (Routes API only). Never prefixed with VITE_, never sent to the browser. */
    GOOGLE_MAPS_API_KEY: z.string().trim().optional(),
    /** Traffic-aware durations cost more per call, so they are off by default. */
    ROUTE_TRAFFIC: z
      .enum(['true', 'false'])
      .default('false')
      .transform((v) => v === 'true'),
  })
  .superRefine((v, ctx) => {
    if (v.ROUTE_PROVIDER === 'google' && !v.GOOGLE_MAPS_API_KEY) {
      ctx.addIssue({
        code: 'custom',
        path: ['GOOGLE_MAPS_API_KEY'],
        message: 'is required when ROUTE_PROVIDER=google (add it to backend/.env)',
      })
    }
  })

const parsed = schema.safeParse(process.env)
if (!parsed.success) {
  console.error('Invalid environment:', z.flattenError(parsed.error).fieldErrors)
  process.exit(1)
}
export const env = parsed.data
