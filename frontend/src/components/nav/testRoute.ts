// Test data only: a straight 1.5 km road east, with a stop at 1 km.
import type { Route, RouteStep } from "@/domain/route"
import type { LatLng } from "@/lib/geo"

const ORIGIN = { lat: 47.56, lng: -52.75 }
const M_PER_DEGREE = 111_195

/** The point `m` metres along the road, and `off` metres north of it. */
export function east(m: number, off = 0): LatLng {
  return {
    lat: ORIGIN.lat + off / M_PER_DEGREE,
    lng: ORIGIN.lng + m / (M_PER_DEGREE * Math.cos((ORIGIN.lat * Math.PI) / 180)),
  }
}

const step = (instruction: string, maneuver: RouteStep["maneuver"], pathIndex: number, distanceM = 0): RouteStep => ({
  instruction,
  maneuver,
  pathIndex,
  distanceM,
  minutes: distanceM / 500,
  ...(maneuver !== "arrive" && { street: instruction.replace(/^.* onto /, "") }),
})

export const testRoute: Route = {
  id: "r",
  origin: { label: "Home", ...east(0) },
  destination: { label: "Mall", ...east(1500) },
  path: [east(0), east(500), east(800), east(1000), east(1500)],
  legs: [
    {
      label: "Gas",
      distanceKm: 1,
      minutes: 2,
      stop: { label: "Gas", ...east(1000) },
      steps: [
        step("Head east onto A St", "straight", 0, 500),
        step("Turn left onto B St", "left", 1, 500),
        step("Arrive at Gas", "arrive", 3),
      ],
    },
    {
      label: "Mall",
      distanceKm: 0.5,
      minutes: 1,
      stop: { label: "Mall", ...east(1500) },
      steps: [step("Continue onto C St", "straight", 3, 500), step("Arrive at Mall", "arrive", 4)],
    },
  ],
  totalKm: 1.5,
  totalMinutes: 3,
  source: "google",
}
