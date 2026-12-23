import 'dotenv/config'
import { ConfigError, loadConfig } from './core/config.js'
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
// Local development only: the Vercel entry (app.ts) leaves "delete all my data" off.
createApp({ ...deps, allowDeleteAll: true }).listen(config.PORT, () => {
  deps.logger.info(`API listening on http://localhost:${config.PORT}`)
})
