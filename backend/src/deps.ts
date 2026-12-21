import type { Config } from './core/config.js'
import { createPool } from './core/db/pool.js'
import { createLogger, type Logger } from './core/logger.js'
import type { AppDeps } from './createApp.js'
import { createGooglePlaceProvider } from './providers/google/googlePlaceProvider.js'
import { createGoogleRouteProvider } from './providers/google/googleRouteProvider.js'
import { createOpenAiLlmProvider } from './providers/openai/openaiLlmProvider.js'
import type { Providers } from './providers/index.js'

// The one place that picks real implementations. Google and OpenAI are the only providers; a failure is reported, never faked.
export function createProviders(config: Pick<Config, 'GOOGLE_MAPS_API_KEY' | 'ROUTE_TRAFFIC' | 'OPENAI_API_KEY' | 'OPENAI_MODEL'>, log: Logger): Providers {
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
    llmProvider: config.OPENAI_API_KEY
      ? createOpenAiLlmProvider({
          apiKey: config.OPENAI_API_KEY,
          model: config.OPENAI_MODEL,
          log: log.child({ provider: 'openai' }),
        })
      : null,
  }
}

/** The real dependencies: the logger, one database pool and the providers. */
export function createDeps(config: Config): AppDeps {
  const logger = createLogger({ level: config.LOG_LEVEL, pretty: config.LOG_PRETTY })
  return { config, logger, pool: createPool(config), ...createProviders(config, logger) }
}
