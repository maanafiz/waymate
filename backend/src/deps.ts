import type { Config } from './core/config/env.js'
import { createPool } from './core/db/pool.js'
import type { AppDeps } from './createApp.js'
import { createProviders } from './providers/index.js'

/** The real dependencies: one database pool and the Google providers. */
export const createDeps = (config: Config): AppDeps => ({
  config,
  pool: createPool(config),
  ...createProviders(config),
})
