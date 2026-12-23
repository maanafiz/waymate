# Waymate frontend

The frontend is a React app written in TypeScript, built with Vite and styled with Tailwind CSS v4 and shadcn/ui.

## How to run it

```bash
npm install
cp .env.example .env   # then fill in your keys
npm run dev
```

Start the backend first (see [`backend/README.md`](../backend/README.md)). In dev, Vite forwards `/api` requests to `http://localhost:3001`, so you can leave `VITE_API_URL` empty. Set it only when the API lives on another origin, meaning a different domain or port.

## Scripts

- `npm run dev`: start the dev server
- `npm run build`: type-check and build for production
- `npm run lint`: lint with oxlint
- `npm test`: run the tests once (Vitest, jsdom)
- `npm run preview`: serve the production build locally

## Google Maps setup

The map needs two things: a browser API key, and a Map ID that carries the Waymate style. Both go in `frontend/.env`, which git ignores. Don't commit them.

1. In [Google Cloud Console](https://console.cloud.google.com/), create a project (for example "Waymate").
2. Link a billing account, because Google Maps Platform requires one even for free-tier use.
   Set a budget alert under Billing → Budgets & alerts so Google warns you before any charge.
3. Under **APIs & Services → Library**, enable **Maps JavaScript API**, **Places API (New)** (place
   suggestions in Add Trip) and **Geocoding API** (the street address of your position).
   The backend computes routes with its own key, so the browser key doesn't need Routes API.
4. Under **Google Maps Platform → Keys & Credentials**, create an API key, then restrict it:
   - Application restriction: **Websites**, add `http://localhost:5173/*` (and your deployed site's address)
   - API restriction: **Maps JavaScript API**, **Places API (New)** and **Geocoding API**
5. Under **Google Maps Platform → Map Styles**, click **Create style**, open the **JSON** tab,
   click **Upload JSON File** and pick [`google-maps-style.json`](google-maps-style.json)
   (or paste its contents). Click **Customize**, then **Save**, and name it "Waymate".
6. Under **Google Maps Platform → Map Management**, create a Map ID:
   name "Waymate web", type **JavaScript**, **Vector**. Open it and set its light-mode style to "Waymate".
7. Copy `.env.example` to `.env` and fill in `VITE_GOOGLE_MAPS_API_KEY` and `VITE_GOOGLE_MAPS_MAP_ID`,
   then restart `npm run dev`.

Style changes in Cloud Console can take a few minutes to show up. If you skip the Map ID, the map still works but has Google's default look.

## Map component

`src/components/map/` exports these pieces:

- `<WaymateMap>`: the full-screen map with the Waymate badge, loading and error states.
  Its `children` are drawn on the map, and `overlay` sits on top of it (for buttons and panels).
- `<UserLocationMarker position accuracyMeters? simulated? />`: the "you are here" dot.
- `<RouteLayer route padding? fit? />`: draws a route and, by default, fits the map to it.
- `usePanTo()`: returns `(position, zoom?) => void`, usable in `children` or `overlay`.
- `useZoom()`: zoom controls for the map.

Positions use the shared `LatLng` type from `src/lib/geo.ts`.

## Driving: live and simulated GPS

The driving screen follows the device's actual GPS (`watchPosition`, high accuracy) and keeps the screen awake while you drive.

The app ignores GPS readings less accurate than 50 m, and a stop counts as reached when you're within 40 m of it. If three readings in a row are more than 50 m from the route, you're off route. The app then shows a notice for 2 seconds. After that, it asks the backend for a new route from where you are, at most once every 30 seconds.

For demos, I added two ways to fake the drive. The "Then ..." button simulates GPS by jumping to where the next step starts. From then on, the app ignores the actual GPS and shows a "Simulated GPS" badge. The simulation menu, also demo-only, has buttons that force the alert states: off route, rerouting, reroute failed, GPS weak and GPS lost. GPS weak and GPS lost exist only in that menu, because nothing detects them from actual readings yet.

## Code layout

```
src/
  api/          The HTTP client and its error type
  services/     The backend behind interfaces (ChatAgent, TripService); index.ts wires the actual ones
  domain/       Trip, route and chat types
  hooks/        Location, trip session, wake lock, online status
  lib/          Small helpers: geo, address, formatting, reverse geocoding
  components/
    chat/       Mate: messages, place choices, the times card, Start over
    trip/       Add Trip (add/), the trip card (card/) and History (history/)
    nav/        The driving screen, route tracking and the simulation buttons
    map/        The map and its layers
    shared/     Presentational pieces used across features
    ui/         shadcn/ui primitives
```
