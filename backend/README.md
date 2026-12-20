# Waymate backend

Express + TypeScript + PostgreSQL.

## Run it

```powershell
cd backend
npm install
copy .env.example .env       # then edit if needed
docker compose up -d         # Postgres on localhost:5433
npm run migrate              # create tables
npm run seed                 # create the demo user
npm run dev                  # API on http://localhost:3001
```

## Auth assumption

Auth is **stubbed**. Every request under `/api` (except `/api/health`) acts as one
seeded fake user (`Demo User`, id in `src/config/demoUser.ts`). Real login later
replaces `src/middleware/currentUser.ts` only; routes read `req.user.id`.

## Endpoints

| Method | Path | What it does |
| --- | --- | --- |
| GET | `/api/health` | Liveness check |
| POST | `/api/routes/preview` | Compute a route from places, saves nothing |
| POST | `/api/trips` | Add a trip (`clientRequestId` makes retries safe) |
| GET | `/api/trips?limit=&cursor=&include=legs` | History, newest first, no paths. `include=legs` adds each trip's `origin` and `legs` (no steps) |
| GET | `/api/trips/:id` | Full trip: legs, steps, path |
| PUT | `/api/trips/:id` | Replace the plan (stops, start, destination, arrive time). Only `in_progress` trips |
| PATCH | `/api/trips/:id` | Change `name` or `status` |
| POST | `/api/trips/:id/stops/:stopId/arrive` | Mark a stop reached |
| DELETE | `/api/trips/:id` | Soft delete |
| POST | `/api/trips/:id/restore` | Undo a delete |

Errors always look like `{ "error": { "code", "message", "details?" } }`.

## Request shape

Every place carries coordinates; the server never looks a place up by name. "Current location" is a place whose coordinates are the GPS fix.

```json
POST /api/routes/preview   (POST /api/trips adds clientRequestId, name?, date?, departedAt?)
{
  "from":  { "label": "Current location", "lat": 47.5727, "lng": -52.7332 },
  "stops": [{ "label": "Signal Hill", "lat": 47.5701, "lng": -52.6814 }],
  "to":    { "label": "St. John's Airport", "lat": 47.6186, "lng": -52.7519 },
  "arriveBy": "18:30"
}
```

`label` is 1 to 200 characters, `lat` -90..90, `lng` -180..180, `stops` 0 to 8. A missing or out-of-range value is a `400 VALIDATION_ERROR` whose `details.issues` names each field (for example `from.lat`).

A reroute is the same preview call with the current position as `from` and only the stops not yet reached. Save a trip when the drive starts (`POST /api/trips`), call `arrive` per stop, and `PATCH` the status at the end.

Provider failures use the standard shape with `details.retryable`: `503 PROVIDER_UNAVAILABLE` and `504 PROVIDER_TIMEOUT` are retryable, `502 PROVIDER_BAD_RESPONSE` is not, and `422 NO_ROUTE` means no driving route exists. Responses carry `X-Request-Id`, and each request writes one JSON log line.

## Route provider: mock or Google

`ROUTE_PROVIDER` in `.env` picks the implementation (`mock` is the default and works offline).

- `mock`: straight lines between the coordinates you send. Use `error` or `nowhere` as the destination label to try a provider failure or "no route".
- `google`: Google Routes API (`computeRoutes`), real roads, steps and minutes. Needs `GOOGLE_MAPS_API_KEY`; the server exits at boot with a clear message if it is missing. A Google failure never falls back to the mock.

Getting the server key: in Google Cloud Console create an API key **separate from the browser key**, restrict it to the **Routes API** only (no Maps JavaScript or Places), and set a daily quota cap for Routes. Put it in `backend/.env` as `GOOGLE_MAPS_API_KEY` (no `VITE_` prefix; never commit `.env`). `ROUTE_TRAFFIC=true` turns on traffic-aware durations, which cost more per call (off by default).

Check it end to end with `npm run smoke:google`: it routes one St. John's trip with a stop, prints legs and steps with `source: google`, and checks every step's `pathIndex` lies inside the path and never goes backwards.

Preview is limited to 30 requests a minute per user (on top of the general 100).
