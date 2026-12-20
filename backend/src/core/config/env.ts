import { z } from 'zod'

const schema = z.object({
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

export type Config = z.infer<typeof schema>

/** The environment is missing or has a bad value. The message lists each field. */
export class ConfigError extends Error {
  constructor(public fieldErrors: Record<string, string[] | undefined>) {
    super(`Invalid environment: ${JSON.stringify(fieldErrors)}`)
    this.name = 'ConfigError'
  }
}

/** Parse the settings once, at startup. Nothing reads process.env on import, so tests can build the app with any config. */
export function loadConfig(source: Record<string, string | undefined> = process.env): Config {
  const parsed = schema.safeParse(source)
  if (!parsed.success) throw new ConfigError(z.flattenError(parsed.error).fieldErrors)
  return parsed.data
}
