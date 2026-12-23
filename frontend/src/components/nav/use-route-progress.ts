import { useMemo, useState } from "react"

import type { Route } from "@/domain/route"
import type { LatLng } from "@/lib/geo"
import { buildTrack, followFix, nextStepProgress, START, type Fix, type Progress, type Track } from "./routeTracking"

interface State {
  track: Track
  progress: Progress
  /** The last reading used. Each GPS reading is a new object, even at the same place. */
  seen: LatLng | null
}

/**
 * Follows the route with the GPS readings passed in (null = don't follow).
 * A new route, after a reroute, starts again from its first step.
 */
export function useRouteProgress(route: Route, fix: Fix | null) {
  // Measured once per route: a long line has thousands of points.
  const track = useMemo(() => buildTrack(route), [route])
  const [state, setState] = useState<State>({ track, progress: START, seen: null })

  // Adjusted during render, so the screen never shows a step the driver has passed.
  let current = state
  if (current.track !== track) current = { track, progress: { ...START, at: current.progress.at }, seen: null }
  if (fix && fix.position !== current.seen)
    current = { track, progress: followFix(track, current.progress, fix), seen: fix.position }
  if (current !== state) setState(current)

  return {
    track,
    progress: current.progress,
    /** Mock: jump to the next step without GPS. */
    skipToNextStep: () => setState({ ...current, progress: nextStepProgress(track, current.progress) }),
  }
}
