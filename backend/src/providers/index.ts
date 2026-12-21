import type { LlmProvider } from './llmProvider.js'
import type { PlaceProvider } from './placeProvider.js'
import type { RouteProvider } from './routeProvider.js'

/** Every outside-service port the app needs. Which implementation fills them is decided in deps.ts. */
export type Providers = {
  routeProvider: RouteProvider
  placeProvider: PlaceProvider
  /** null when no AI key is set: the app runs and only chat is unavailable. */
  llmProvider: LlmProvider | null
}
