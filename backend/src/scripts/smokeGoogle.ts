import 'dotenv/config'
import { loadConfig } from '../core/config/env.js'
import { createLogger } from '../core/logger.js'
import { createProviders } from '../providers/index.js'

// Manual check: routes one St. John's trip with a stop through the real Google provider.
// Needs GOOGLE_MAPS_API_KEY in backend/.env. Run: npm run smoke:google

const { routeProvider } = createProviders(
  loadConfig({ DATABASE_URL: 'postgres://unused/smoke', ...process.env }),
  createLogger(),
)

const route = await routeProvider.computeRoute({
  from: { label: 'Memorial University', lat: 47.5727, lng: -52.7332, gps: false },
  stops: [{ label: 'Signal Hill', lat: 47.5701, lng: -52.6814 }],
  to: { label: "St. John's Airport", lat: 47.6186, lng: -52.7519 },
})

console.log(`source: ${route.source}  total: ${route.totalKm} km, ${route.totalMinutes} min, path points: ${route.path.length}`)
let prev = 0
let ok = true
for (const stop of route.stops) {
  console.log(`\nLeg to ${stop.label}: ${stop.legKm} km, ${stop.legMinutes} min`)
  for (const s of stop.steps) {
    console.log(`  [${s.pathIndex}] ${s.maneuver.padEnd(8)} ${s.distanceM} m  ${s.instruction}`)
    if (s.pathIndex < prev || s.pathIndex >= route.path.length) ok = false
    prev = s.pathIndex
  }
}
console.log(`\npathIndex inside the path and non-decreasing: ${ok ? 'yes' : 'NO'}`)
process.exit(ok && route.source === 'google' ? 0 : 1)
