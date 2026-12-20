import type { Route } from "@/domain/route"


/**
 * MOCK ROUTE: hand-placed points from downtown St. John's toward Avalon Mall.
 * They roughly follow the area but are NOT snapped to real roads. The real
 * routing service will return the same Route shape.
 */
export const mockRoute: Route = {
  id: "mock-avalon-mall",
  origin: { label: "Downtown", lat: 47.5615, lng: -52.7126 },
  destination: { label: "Avalon Mall", lat: 47.5517, lng: -52.7745 },
  path: [
    { lat: 47.5615, lng: -52.7126 },
    { lat: 47.5632, lng: -52.7205 },
    { lat: 47.5618, lng: -52.7283 },
    { lat: 47.5601, lng: -52.7342 }, // Fuel
    { lat: 47.5588, lng: -52.7410 },
    { lat: 47.5569, lng: -52.7478 },
    { lat: 47.5560, lng: -52.7531 }, // Coffee
    { lat: 47.5549, lng: -52.7598 },
    { lat: 47.5538, lng: -52.7662 },
    { lat: 47.5526, lng: -52.7711 },
    { lat: 47.5517, lng: -52.7745 }, // Avalon Mall
  ],
  legs: [
    {
      label: "Fuel",
      distanceKm: 1.9,
      minutes: 5,
      stop: { label: "Fuel", lat: 47.5601, lng: -52.7342 },
      steps: [],
    },
    {
      label: "Coffee",
      distanceKm: 2.6,
      minutes: 15,
      stop: { label: "Coffee", lat: 47.556, lng: -52.7531 },
      steps: [],
    },
    {
      label: "Avalon Mall",
      distanceKm: 1.7,
      minutes: 5,
      stop: { label: "Avalon Mall", lat: 47.5517, lng: -52.7745 },
      steps: [],
    },
  ],
  totalKm: 6.2,
  totalMinutes: 25,
  arriveBy: "16:30",
  source: "mock",
}
