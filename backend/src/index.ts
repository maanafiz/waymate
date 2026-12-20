import 'dotenv/config'
import { ConfigError, loadConfig } from './core/config/env.js'
import { createApp } from './createApp.js'
import { createDeps } from './deps.js'

let config
try {
  config = loadConfig()
} catch (err) {
  if (!(err instanceof ConfigError)) throw err
  console.error('Invalid environment:', err.fieldErrors)
  process.exit(1)
}

createApp(createDeps(config)).listen(config.PORT, () => {
  console.log(`API listening on http://localhost:${config.PORT}`)
})
