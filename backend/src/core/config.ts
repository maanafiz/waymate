import { z } from 'zod'

const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const
const bool = z
  .enum(['true', 'false'])
  .default('false')
  .transform((v) => v === 'true')

const schema = z.object({
  PORT: z.coerce.number().int().default(3001),
  DATABASE_URL: z.url({
    protocol: /^postgres(ql)?$/,
    error: 'must be a postgres:// or postgresql:// URL',
  }),
  FRONTEND_ORIGIN: z
    .url({ protocol: /^https?$/, error: 'must be an http:// or https:// URL, e.g. http://localhost:5173' })
    .default('http://localhost:5173'),
  /** Server-side Google key (Routes API and Places API (New)). Never prefixed with VITE_, never sent to the browser. */
  GOOGLE_MAPS_API_KEY: z.string().trim().min(1, 'is required (add it to backend/.env)'),
  /** Traffic-aware durations cost more per call, so they are off by default. */
  ROUTE_TRAFFIC: bool,
  /** Which model vendor answers the chat. */
  AI_PROVIDER: z.enum(['gemini', 'openai']).default('gemini'),
  /** Server-side AI keys. Optional: without the chosen one the app runs and only chat is unavailable. */
  GEMINI_API_KEY: z
    .string()
    .trim()
    .optional()
    .transform((v) => v || undefined),
  GEMINI_MODEL: z.string().trim().min(1).default('gemini-3.5-flash-lite'),
  OPENAI_API_KEY: z
    .string()
    .trim()
    .optional()
    .transform((v) => v || undefined),
  OPENAI_MODEL: z.string().trim().min(1).default('gpt-6-luna'),
  /** Where chat place searches look when the person's location is not known, as "lat,lng". Unset: St. John's, NL. */
  DEFAULT_AREA: z
    .string()
    .trim()
    .optional()
    .transform((v, ctx) => {
      if (!v) return undefined
      const [lat, lng, extra] = v.split(',').map((n) => Number(n.trim()))
      if (extra !== undefined || !(Math.abs(lat) <= 90) || !(Math.abs(lng) <= 180)) {
        ctx.addIssue({ code: 'custom', message: 'must be "lat,lng", e.g. 47.5615,-52.7126' })
        return z.NEVER
      }
      return { lat, lng }
    }),
  LOG_LEVEL: z.enum(LOG_LEVELS).default('info'),
  /** Human-readable logs for local dev. Needs the pino-pretty dev dependency, so never set it in production. */
  LOG_PRETTY: bool,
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
