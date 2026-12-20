import type { Config } from './core/config/env.js'
import { createPool } from './core/db/pool.js'
import { createLogger } from './core/logger.js'
import type { AppDeps } from './createApp.js'
import { createProviders } from './providers/index.js'

/** The real dependencies: the logger, one database pool and the Google providers. */
export function createDeps(config: Config): AppDeps {
  const logger = createLogger({ level: config.LOG_LEVEL, pretty: config.LOG_PRETTY })
  return { config, logger, pool: createPool(config), ...createProviders(config, logger) }
}
