import 'dotenv/config'
import { ConfigError, loadConfig } from './core/config/env.js'
import { createApp } from './createApp.js'
import { createDeps } from './deps.js'

let config
try {
  config = loadConfig()
} catch (err) {
  if (!(err instanceof ConfigError)) throw err
  // The logger needs the config, so this one message goes straight to stderr.
  console.error('Invalid environment:', err.fieldErrors)
  process.exit(1)
}

const deps = createDeps(config)
createApp(deps).listen(config.PORT, () => {
  deps.logger.info(`API listening on http://localhost:${config.PORT}`)
})
