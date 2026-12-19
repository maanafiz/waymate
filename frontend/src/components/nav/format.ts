/** Rounds a distance so the banner doesn't flicker: 10 m steps under 100 m, 50 m steps under 1 km, then 0.1 km. */
export function formatDistance(metres: number): string {
  const m = Math.max(0, metres)
  if (m < 100) return `${Math.round(m / 10) * 10} m`
  if (m < 1000) return `${Math.round(m / 50) * 50} m`
  return `${(m / 1000).toFixed(1)} km`
}
