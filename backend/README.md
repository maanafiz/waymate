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

## Code layout

```
src/
  app.ts          Vercel entry: default-exports the real app
  index.ts        Local entry (npm run dev): loads .env, builds the app, listens
  createApp.ts    Composition root: wires modules to their dependencies (config, pool, providers)
  deps.ts         Builds the real dependencies: the logger, one pg pool, the Google providers and the chat model
  modules/        One folder per feature: always routes + schemas; a service only if it has business rules,
                  a repository only if it stores data (no layers added for symmetry).
                  Entity persistence is <feature>.repository.ts; append-only logs are *Store (conversationStore, runLog)
    trips/        Trip history and editing: routes -> service (rules) -> repository (all SQL, Kysely);
                  trips.mapper.ts turns records into API shapes and owns the list cursor
    places/       Place search (routes -> place provider, no service: there are no rules)
    routing/      Route preview (routes -> mapper -> route provider, no service)
    agent/        AI trip planner (Mate): routes (SSE) -> service (one turn) -> agent.loop.ts (model + tools,
                  with limits); agent.prompts.ts holds the system prompt and what the model sees;
                  tools/ (registry + one file per tool) call the providers; tripPlanning.ts does route
                  and arrival maths in code. If it ever needs trips, it gets an interface wired in createApp.ts
    privacy/      "Start over" and "Delete my data": permanent deletes across the trips and chat tables, in one
                  transaction per request (routes -> repository, no service)
    health/
  providers/      Interfaces at the root (RouteProvider, PlaceProvider, LlmProvider); adapters in google/,
                  gemini/, openai/; llm/ is shared support for the model adapters (deadline, contract test)
  shared/         Shared kernel: contracts used across modules and providers (schemas, geo, path storage codec,
                  the trip draft Mate plans)
  core/           Infrastructure only: config, logger, errors, db/, auth/ (stub), http/ (error handler, rate limits)
  docs/           The OpenAPI spec, built from the route schemas
  eval/           The 14 evaluation cases, their runner and the report writer (npm run eval)
  scripts/        One-off commands: seed, smoke:google, smoke:llm, archGraph (npm run arch)
```

Nothing reads `process.env` on import: `loadConfig()` runs once at startup, so tests build the app with `createApp(fakes)`.

`npm run arch` checks the layer rules in `.dependency-cruiser.cjs` and redraws [`docs/backend-dependency-graph.md`](../docs/backend-dependency-graph.md).

## Database access

Queries use [Kysely](https://kysely.dev), a typed SQL builder, on the same `pg` pool. It is not an ORM:
each repository method is one SQL statement you can read, and the compiler checks every table, column
and type against the real schema. Columns are `snake_case` in Postgres and `camelCase` in TypeScript.

The database types in `src/core/db/schema.ts` are **generated** from the migrated database; don't edit
them by hand. After changing a migration:

```powershell
npm run migrate
npm run db:types           # regenerate src/core/db/schema.ts (settings in .kysely-codegenrc.json)
npm run db:types:check     # fails if the committed types no longer match the database
```

`trips.status`, `trip_stops.kind` and `trip_stops.steps` get exact types through overrides in
`.kysely-codegenrc.json`, because Postgres stores them as `text` and `jsonb`. So do the columns of the
`live_trips` view (every trip except Mate's drafts), because Postgres reports every view column as nullable. The generator may print
"Failed to parse type expression" for those overrides; that warning is harmless, the file is still correct.

Schema changes stay plain SQL migrations in `migrations/` (node-pg-migrate).

The `*.db.test.ts` files check the `live_trips` view and the permanent deletes against a real Postgres. They run only with
`TEST_DATABASE_URL` set to an empty, migrated database; `npm test` skips it otherwise.

## Auth assumption

Auth is **stubbed**. Every request under `/api` (except `/api/health` and `/api/docs`) acts as one
seeded fake user (`Demo User`, id in `src/core/auth/demoUser.ts`). Real login later
replaces `src/core/auth/currentUser.ts` only; routes read `req.user.id`.

## Endpoints

| Method | Path | What it does |
| --- | --- | --- |
| GET | `/api/health` | Liveness check |
| GET | `/api/docs` | Scalar API reference: every endpoint with request and response examples, open without auth |
| GET | `/api/docs/openapi.json` | The OpenAPI 3.1 spec the reference page reads |
| POST | `/api/chat` | Send Mate a message (see "Chat: Gemini or OpenAI") |
| POST | `/api/places/search` | Real places for typed text: `{ text, near? }` returns `{ places, source }` (up to 5) |
| POST | `/api/routes/preview` | Compute a route from places, saves nothing |
| POST | `/api/trips` | Add a trip (`clientRequestId` makes retries safe) |
| POST | `/api/trips/:id/start` | Start the trip Mate planned: same body as a new trip, saved onto its draft |
| GET | `/api/trips?limit=&cursor=&include=legs` | History, newest first, no paths. `include=legs` adds each trip's `origin` and `legs` (no steps) |
| GET | `/api/trips/:id` | Full trip: legs, steps, path |
| PUT | `/api/trips/:id` | Replace the plan (stops, start, destination, arrive time). Only `in_progress` trips |
| PATCH | `/api/trips/:id` | Change `name` or `status` |
| POST | `/api/trips/:id/stops/:stopId/arrive` | Mark a stop reached |
| DELETE | `/api/trips/:id` | Soft delete |
| POST | `/api/trips/:id/restore` | Undo a delete |
| DELETE | `/api/chat/:conversationId` | "Start over": permanently deletes one chat's messages, draft and run records. A trip started from it stays |
| DELETE | `/api/me/data` | "Delete my data": permanently deletes every trip, draft, message and run record, and returns the counts. Local dev only: the public demo answers `403 DELETE_ALL_DISABLED`, because login is stubbed |

The docs are built from the same zod schemas the routes validate with (`src/docs/openapi.ts`), so they match the code. When you add or change a route, register it there too and add it to the operation list in `src/docs/openapi.test.ts`.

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

`date` and `departedAt` are the user's **local** date and time (the app always sends them). If a client
leaves them out, the server fills both from its own clock in **UTC**, so the pair never mixes time zones.

`label` is 1 to 200 characters, `lat` -90..90, `lng` -180..180, `stops` 0 to 8. A missing or out-of-range value is a `400 VALIDATION_ERROR` whose `details.issues` names each field (for example `from.lat`).

A reroute sends the current position as `from` and only the stops not yet reached. A saved trip gets its plan replaced (`PUT /api/trips/:id`); an unsaved one uses the preview call. Save a trip when the drive starts (`POST /api/trips`), call `arrive` per stop, and `PATCH` the status at the end.

Provider failures use the standard shape with `details.retryable`: `503 PROVIDER_UNAVAILABLE` and `504 PROVIDER_TIMEOUT` are retryable, `502 PROVIDER_BAD_RESPONSE` is not, and `422 NO_ROUTE` means no driving route exists. Responses carry `X-Request-Id`, and each request writes one JSON log line.

## Chat: Gemini or OpenAI

`POST /api/chat` `{ conversationId, message, location?, now?, places? }` streams the reply as Server-Sent Events: `status` events `{ text }`, then `done` with `{ parts, places? }`, or `error` with `{ code, message, destination? }` if it fails halfway. Mate can find real places by name, address or kind (`search_places`; the code picks where to look from what the place is and which slot it fills: a name, or a kind of start, around the person; a kind of destination around the start; a kind of stop along the route. Without the person's location, "around the person" is the default area, St. John's, NL, or `DEFAULT_AREA=lat,lng`. Optionally only with wheelchair-accessible parking; closed places and transit stops are left out), say something and ask questions on one card, places to tap or answers to type (`reply`, which ends the turn), record what was settled and check the route and its times (`update_trip`), and show the times card or the trip to start (`show_trip`, which picks the card in code). The trip being planned is kept per conversation as a draft (a `trips` row with status `draft`, never in the trips API); the `trip-plan` part's `tripId` is started with `POST /api/trips/{id}/start`. "here" can be the start, a stop or the destination. Stop estimates come from a fixed table in code. Mate never starts a trip. Arrival times are worked out in code, from the server's clock and the offset in `now`. `places` in `done` is for the client to send back with its next message. The model passes place ids, never coordinates, and a turn is limited to 25 seconds, 6 model calls and 8 provider calls (`modules/agent`). Every model call must end in a tool call; a model that answers in words alone is asked once more, then the turn fails.

`AI_PROVIDER` picks the vendor: `gemini` (the default) or `openai`. Only that vendor's key is used. Without it, the app still runs and chat answers `503 CHAT_UNAVAILABLE`.

For Gemini, set `GEMINI_API_KEY` in `backend/.env` (optional `GEMINI_MODEL`, default `gemini-3.5-flash-lite`). For OpenAI, set `AI_PROVIDER=openai` and `OPENAI_API_KEY` (optional `OPENAI_MODEL`, default `gpt-6-luna`). Then run `npm run migrate` to create the `chat_messages` and `agent_runs` tables.

Check the real models with `npm run smoke:llm`: for each vendor whose key is set, the model asks for a tool, gets a made-up result and answers.

Each turn that reaches the model adds a row to `agent_runs`: model, prompt version, model calls, tool names with their success and time, tokens, latency and outcome. It holds no message text and no places, and a failed write does not fail the chat.

The model gets the last 10 messages, 10 seconds to start answering and 30 to finish. A reply that fails or is stopped is not saved.

Messages stay in Postgres until the person deletes them ("Start over" or "Delete my data"); nothing expires them yet. OpenAI is asked not to store them as responses (`store: false`). On Gemini's free tier Google uses what is sent to improve its products, so keep real personal data off it.

## Evaluation

14 single-message cases check what the agent does: the card, the saved trip and the tool calls, not the wording (`src/eval/`).

- `npm test` runs them against a fake model: a right answer passes and a wrong one fails.
- `npm run eval` runs them against real models, 5 times each on `gemini-3.5-flash-lite` and `gpt-6-luna`, with Google, the clock and storage faked. It needs `GEMINI_API_KEY` and `OPENAI_API_KEY`, costs money and writes [`docs/evaluation/results.md`](../docs/evaluation/results.md) and `results.json`. A 5-second pause between runs (`EVAL_PAUSE_MS`) makes a rate limit less likely to count against a model.
- `npm run eval -- --fake` checks the wiring without calling a model.
- `EVAL_MODELS`, `EVAL_RUNS` and `EVAL_CASES` (for example `1,2`) narrow a run; it is then written to `docs/evaluation/partial.md`, never over the full report.

## Logging

[pino](https://getpino.io) writes JSON lines to stdout, which is what Vercel collects. The logger is
built once in `deps.ts` and passed in; nothing logs through a global.

- **One line per request:** `reqId`, `method`, `route` (the pattern, such as `/api/trips/:id`), `status`, `ms`.
- **Request id:** every response has `X-Request-Id`. A caller's own `X-Request-Id` is reused if it is at most
  64 letters, digits, `.`, `_` or `-`; otherwise the server makes a new one. Errors logged while handling a
  request carry the same `reqId`.
- **Unexpected errors (500):** logged with their stack; the client only sees `INTERNAL`.
- **Never logged:** request and response bodies (they hold places and positions), headers, and any `key`
  query value. Authorization, cookie and `X-Goog-Api-Key` headers are also redacted as a fallback.
- **Settings:** `LOG_LEVEL` (`info` by default; `debug`, `warn`, `silent`, ...). `LOG_PRETTY=true` prints
  readable lines in local dev only: it needs the `pino-pretty` dev dependency, so leave it off in production.

## Route provider: Google

Routes come from the Google Routes API (`computeRoutes`): real roads, steps and minutes. There is no mock provider; the server will not start without `GOOGLE_MAPS_API_KEY`, and a Google failure is reported (`502`/`503`/`504`), never faked.

Getting the server key: in Google Cloud Console create an API key **separate from the browser key**, restrict it to the **Routes API**, **Places API (New)** and **Geocoding API** only (no Maps JavaScript), and set a daily quota cap for Routes. Put it in `backend/.env` as `GOOGLE_MAPS_API_KEY` (no `VITE_` prefix; never commit `.env`). `ROUTE_TRAFFIC=true` turns on traffic-aware durations, which cost more per call (off by default).

Check it end to end with `npm run smoke:google`: it routes one St. John's trip with a stop, prints legs and steps with `source: google`, and checks every step's `pathIndex` lies inside the path and never goes backwards.

Preview is limited to 30 requests a minute per user (on top of the general 100). Chat messages and new trips (including starts) are limited to 20 a minute each.
