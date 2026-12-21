// Vercel only picks an entry file whose text imports express. Don't remove.
import 'express'
import { loadConfig } from './core/config.js'
import { createApp } from './createApp.js'
import { createDeps } from './deps.js'

// Vercel's server entry: it finds src/app.ts and serves its default export. Vercel supplies the
// environment, so no dotenv here. Local dev starts through src/index.ts instead and never loads this file.
export default createApp(createDeps(loadConfig()))
