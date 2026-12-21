import type { Config } from './core/config.js'
import { createPool } from './core/db/pool.js'
import { createLogger, type Logger } from './core/logger.js'
import type { AppDeps } from './createApp.js'
import { createGeminiLlmProvider } from './providers/gemini/geminiLlmProvider.js'
import { createGooglePlaceProvider } from './providers/google/googlePlaceProvider.js'
import { createGoogleRouteProvider } from './providers/google/googleRouteProvider.js'
import { createOpenAiLlmProvider } from './providers/openai/openaiLlmProvider.js'
import type { LlmProvider } from './providers/llmProvider.js'
import type { Providers } from './providers/index.js'

/** The chosen vendor's model, or null when its key is not set. */
function createLlm(
  config: Pick<Config, 'AI_PROVIDER' | 'GEMINI_API_KEY' | 'GEMINI_MODEL' | 'OPENAI_API_KEY' | 'OPENAI_MODEL'>,
  log: Logger,
): LlmProvider | null {
  const gemini = config.AI_PROVIDER === 'gemini'
  const apiKey = gemini ? config.GEMINI_API_KEY : config.OPENAI_API_KEY
  if (!apiKey) return null
  const create = gemini ? createGeminiLlmProvider : createOpenAiLlmProvider
  return create({
    apiKey,
    model: gemini ? config.GEMINI_MODEL : config.OPENAI_MODEL,
    log: log.child({ provider: config.AI_PROVIDER }),
  })
}

// The one place that picks real implementations. Google serves places and routes, Gemini or OpenAI the chat; a failure is reported, never faked.
export function createProviders(config: Pick<Config, 'GOOGLE_MAPS_API_KEY' | 'ROUTE_TRAFFIC' | 'AI_PROVIDER' | 'GEMINI_API_KEY' | 'GEMINI_MODEL' | 'OPENAI_API_KEY' | 'OPENAI_MODEL'>, log: Logger): Providers {
  return {
    routeProvider: createGoogleRouteProvider({
      apiKey: config.GOOGLE_MAPS_API_KEY,
      traffic: config.ROUTE_TRAFFIC,
      log: log.child({ provider: 'google-routes' }),
    }),
    placeProvider: createGooglePlaceProvider({
      apiKey: config.GOOGLE_MAPS_API_KEY,
      log: log.child({ provider: 'google-places' }),
    }),
    llmProvider: createLlm(config, log),
  }
}

/** The real dependencies: the logger, one database pool and the providers. */
export function createDeps(config: Config): AppDeps {
  const logger = createLogger({ level: config.LOG_LEVEL, pretty: config.LOG_PRETTY })
  return { config, logger, pool: createPool(config), ...createProviders(config, logger) }
}
