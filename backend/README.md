# Waymate backend

The backend is an Express server written in TypeScript, and it stores data in PostgreSQL.

## How to run it

From the repo root, run these commands. `cp` works in bash and PowerShell. In the Windows Command Prompt, use `copy` instead.

```bash
cd backend
npm install
cp .env.example .env         # then edit if needed
docker compose up -d         # Postgres on localhost:5433
npm run migrate              # create tables
npm run seed                 # create the demo user
npm run dev                  # API on http://localhost:3001
```

## Code layout

```
src/
  app.ts          Vercel entry: default-exports the actual app
  index.ts        Local entry (npm run dev): loads .env, builds the app, listens
  createApp.ts    Composition root: wires modules to their dependencies (config, pool, providers)
  myData.ts       "Delete my data": runs each module's own delete in one transaction (unit of work)
  deps.ts         Builds the actual dependencies: the logger, one pg pool, the Google providers and the chat model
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
                  and arrival maths in code. If it ever needs trips, it gets an interface wired in createApp.ts.
                  chatData.ts deletes its own chat data ("Start over", and its part of "Delete my data")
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

I read every setting in one place. Nothing reads `process.env` when a file is imported, and `loadConfig()` runs once at startup, which lets tests build the app with `createApp(fakes)`.

Run `npm run arch` to check the layer rules in `.dependency-cruiser.cjs` and redraw [`docs/backend-dependency-graph.md`](../docs/backend-dependency-graph.md).

## Database access

I write queries with [Kysely](https://kysely.dev), a typed SQL builder that runs on the same `pg` pool. Kysely isn't an ORM. Each repository method is one SQL statement you can read, and the compiler still checks every table, column and type against the actual schema. Columns are `snake_case` in Postgres and `camelCase` in TypeScript.

The database types in `src/core/db/schema.ts` are generated from the migrated database, so don't edit them by hand. After you change a migration, run:

```powershell
npm run migrate
npm run db:types           # regenerate src/core/db/schema.ts (settings in .kysely-codegenrc.json)
npm run db:types:check     # fails if the committed types no longer match the database
```

A few columns need help to get exact types. Postgres stores `trips.status`, `trip_stops.kind` and `trip_stops.steps` as `text` and `jsonb`, so I set their types with overrides in `.kysely-codegenrc.json`. The columns of the `live_trips` view (every trip except Mate's drafts) have overrides too, because Postgres reports every view column as nullable. The generator may print "Failed to parse type expression" for those overrides. You can ignore it, because the file is still correct.

Schema changes are plain SQL migrations in `migrations/`, run by node-pg-migrate.

### Tables

The migrations create five tables and one view. `trips`, `chat_messages` and `agent_runs` each have a `user_id` that references `users (id)` with `ON DELETE CASCADE`. There is no conversations table: `conversation_id` is a uuid the client picks for each chat, and nothing references it as a foreign key.

**`users`**: `id` (uuid, primary key), `name`, `email` (unique), `created_at`.

**`trips`**: one row per trip, and one row per draft that Mate is planning.

- Keys: `id` (uuid, primary key) and `user_id`. `UNIQUE (user_id, client_request_id)` makes a retried "add trip" return the trip it already saved.
- `status` is `draft`, `in_progress` (the default), `completed` or `cancelled`.
- Trip columns: `client_request_id`, `name`, `trip_date`, `departed_at`, `arrive_by`, `origin_label`, `origin_lat`, `origin_lng`, `origin_gps`, `total_km`, `total_minutes`, `path_encoded` (the route as an encoded polyline), `route_source` and `ended_at`. The origin columns hold the start, and the label, lat and lng are all set or all null.
- `deleted_at` marks a soft delete, and restore clears it. There are also `created_at` and `updated_at`.
- Draft columns: `conversation_id` and `draft` (`jsonb`, holding the start, stops, destination and times Mate has settled so far). A check makes both set on a draft and null on every other trip. Another check (`trips_live_complete`) makes every trip that isn't a draft have `client_request_id`, `name`, `trip_date`, `departed_at`, `total_km`, `total_minutes`, `path_encoded` and `route_source`.
- Unique index `trips_draft_per_conversation` on `(user_id, conversation_id) WHERE status = 'draft'`: one draft per conversation.
- Index `trips_history_idx` on `(user_id, trip_date DESC, departed_at DESC, id DESC)`, leaving out deleted trips and drafts, for the history list.

**`live_trips`** (view): `SELECT * FROM trips WHERE status <> 'draft'` with `LOCAL CHECK OPTION`, so an update through it can't turn a trip into a draft. The trips repository reads and updates trips through this view.

**`trip_stops`**: stops have their own table. Each row is one place after the start, in order, and the last row is the destination. A draft has no rows here, because its stops stay inside `trips.draft` until the person starts it.

- Keys: `id` (uuid, primary key), `trip_id` (references `trips (id)` with `ON DELETE CASCADE`) and `UNIQUE (trip_id, position)`.
- Columns: `position` (0 or more), `kind` (`stop` or `destination`), `label`, `lat`, `lng`, `leg_km` and `leg_minutes` (the drive from the previous point), `steps` (`jsonb`, the turn-by-turn steps, with no default), `arrived_at`, and `planned_minutes` (0 to 240, always null for the destination).
- Unique index `trip_stops_one_destination_idx`: at most one destination per trip.

**`chat_messages`**: what was said in each chat, which is Mate's short-term memory. `id` (`bigint` identity, primary key), `user_id`, `conversation_id`, `role` (`user` or `assistant`), `content` and `created_at`, with an index on `(user_id, conversation_id, id)`.

**`agent_runs`**: one row per chat turn that reached the model. `id` (`bigint` identity, primary key), `user_id`, `conversation_id`, `prompt_version`, `model`, `rounds` (model calls), `tool_calls` (`jsonb`, `[{ name, ok, ms }]` in order, with no arguments and no results), `input_tokens`, `output_tokens`, `latency_ms`, `outcome` and `error_code`, plus `created_at`, with an index on `(user_id, created_at)`. `outcome` is one of `answered`, `asked`, `proposed`, `timeout`, `cancelled`, `limit`, `bad_args`, `model_error` or `error`.

The brief asks for a schema for users/sessions, trips, stops, preferences and evaluation events. This is where each one lives:

| Brief | Where it is |
| --- | --- |
| Users | The `users` table |
| Sessions | No table, because login is stubbed (see "Login is stubbed"). Each chat is keyed by its `conversationId`, which `chat_messages`, `agent_runs` and drafts store as `conversation_id` |
| Trips | The `trips` table, read through `live_trips`. Drafts are `trips` rows with status `draft` |
| Stops | The `trip_stops` table. A draft's stops are inside `trips.draft` until it starts |
| Preferences | Not built. No table stores user preferences |
| Evaluation events | `agent_runs`, one row per live chat turn, plus the offline eval report in [`docs/evaluation/`](../docs/evaluation/results.md) (`results.md` and `results.json`) |

The `*.db.test.ts` files test the `live_trips` view and the permanent deletes against an actual Postgres database. They run only when `TEST_DATABASE_URL` points at an empty, migrated database, and `npm test` skips them otherwise.

## Login is stubbed

There is no actual login yet. Every request under `/api`, except `/api/health` and `/api/docs`, acts as one fake user, `Demo User`, which the seed script creates. Its id is in `src/core/auth/demoUser.ts`. Routes only read `req.user.id`, so adding actual login later means replacing only `src/core/auth/currentUser.ts`.

## Endpoints

| Method | Path | What it does |
| --- | --- | --- |
| GET | `/api/health` | Liveness check |
| GET | `/api/docs` | Scalar API reference: every endpoint with request and response examples, open without auth |
| GET | `/api/docs/openapi.json` | The OpenAPI 3.1 spec the reference page reads |
| POST | `/api/chat` | Send Mate a message (see "Chat: Gemini or OpenAI") |
| POST | `/api/places/search` | Actual places for typed text: `{ text, near? }` returns `{ places, source }` (up to 5) |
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
| DELETE | `/api/chat/:conversationId` | "Start over", in the agent module: permanently deletes one chat's messages, draft and run records, in one transaction. A trip started from it stays |
| DELETE | `/api/me/data` | "Delete my data" (`myData.ts`): runs the trips delete and the agent's delete in one transaction, permanently deleting every trip, draft, message and run record, and returns the counts. Local dev only: the public demo answers `403 DELETE_ALL_DISABLED`, because login is stubbed |

I build the API docs from the same zod schemas the routes use to validate requests (`src/docs/openapi.ts`), so the docs match the code. When you add or change a route, register it there too and add it to the operation list in `src/docs/openapi.test.ts`.

Every error has the same shape: `{ "error": { "code", "message", "details?" } }`.

Every endpoint's full request and response examples are on the live API docs page, `/api/docs`. Two short ones follow.

`POST /api/trips` answers `201` with the saved trip, or `200` with the same trip when its `clientRequestId` was already used:

```jsonc
{
  "id": "<trip-id>", "name": "St. John's Airport", "date": "2026-12-20", "departedAt": "14:05",
  "km": 16, "minutes": 25, "from": "Current location", "to": "St. John's Airport",
  "status": "in_progress", "arriveBy": "18:30",
  "origin": { "label": "Current location", "lat": 47.5727, "lng": -52.7332, "gps": true },
  "legs": [
    {
      "id": "<stop-id>", "label": "Signal Hill", "kind": "stop", "distanceKm": 6.2, "minutes": 11,
      "stop": { "label": "Signal Hill", "lat": 47.5701, "lng": -52.6814 },
      "steps": [{ "instruction": "Turn left onto Logy Bay Rd", "maneuver": "left", "street": "Logy Bay Rd", "distanceM": 850, "minutes": 1.4, "pathIndex": 0 }],
      "arrivedAt": null, "plannedMinutes": null
    }
    // ...then the destination leg, with "kind": "destination"
  ],
  "path": [{ "lat": 47.5727, "lng": -52.7332 }, { "lat": 47.5701, "lng": -52.6814 }, { "lat": 47.6186, "lng": -52.7519 }],
  "routeSource": "google", "endedAt": null, "createdAt": "2026-12-20T17:35:00.000Z"
}
```

`POST /api/chat` answers with an event stream: `status` events while Mate works, then one `done` with the reply's `parts` and the `places` to send back next time:

```text
event: status
data: {"text":"Searching for places…"}

event: done
data: {"parts":[{"type":"text","text":"Which mall do you mean?"},{"type":"place-choices","questions":[{"id":"destination","slot":"destination","question":"Which mall?","places":[{"placeId":"<place-id>","name":"Avalon Mall","address":"48 Kenmount Rd, St. John's, NL","lat":47.5578,"lng":-52.7391,"distanceM":1900}]}],"source":"google"}],"places":[{"placeId":"<place-id>","name":"Avalon Mall","address":"48 Kenmount Rd, St. John's, NL","lat":47.5578,"lng":-52.7391}]}
```

## What a request looks like

Every place in a request carries its coordinates, and the server never looks a place up by name. "Current location" is a place like any other, with the GPS fix as its coordinates.

```json
POST /api/routes/preview   (POST /api/trips adds clientRequestId, name?, date?, departedAt?)
{
  "from":  { "label": "Current location", "lat": 47.5727, "lng": -52.7332 },
  "stops": [{ "label": "Signal Hill", "lat": 47.5701, "lng": -52.6814 }],
  "to":    { "label": "St. John's Airport", "lat": 47.6186, "lng": -52.7519 },
  "arriveBy": "18:30"
}
```

`date` and `departedAt` are the user's **local** date and time, and the app always sends them. If a client leaves them out, the server fills both from its own clock in **UTC**, so the pair never mixes time zones.

The limits are: `label` 1 to 200 characters, `lat` -90..90, `lng` -180..180 and `stops` 0 to 8. A missing or out-of-range value returns `400 VALIDATION_ERROR`, and its `details.issues` names each bad field (for example `from.lat`).

To reroute, send the current position as `from` and only the stops not reached yet. For a saved trip, replace its plan with `PUT /api/trips/:id`. For an unsaved one, use the preview call. Over a whole drive, you save the trip when it starts (`POST /api/trips`), call `arrive` for each stop, and `PATCH` the status at the end.

When an outside provider fails, the error has the standard shape plus `details.retryable`. You can retry `503 PROVIDER_UNAVAILABLE` and `504 PROVIDER_TIMEOUT`, but not `502 PROVIDER_BAD_RESPONSE`. `422 NO_ROUTE` means no driving route exists.

## Chat: Gemini or OpenAI

`POST /api/chat` takes `{ conversationId, message, location?, now?, places? }`. It streams the reply as Server-Sent Events (SSE), which send a one-way stream of updates from the server to the browser. First come `status` events with `{ text }`. Then the stream ends with `done` and `{ parts, places? }`, or with `error` and `{ code, message, destination? }` if the turn fails halfway. The client sends the `places` from `done` back with its next message.

Mate finds actual places by name, address or kind with the `search_places` tool. The code decides where to search, based on what the place is and which slot it fills. For a name, or a kind of start, it searches around the person. It searches for a kind of destination around the start, and for a kind of stop along the route. When the app doesn't have the person's location, "around the person" means the default area: St. John's, NL, or the point set in `DEFAULT_AREA=lat,lng`. A search can ask for places with wheelchair-accessible parking only, and it leaves out closed places and transit stops.

The `reply` tool puts Mate's message and its questions on one card, with places to tap or answers to type, and ends the turn. `update_trip` records what has been settled and checks the route and its times. `show_trip` shows either the times card or the trip to start, and the code picks which card.

While Mate plans, the server keeps the trip as a draft for each conversation. A draft is a `trips` row with status `draft`, and it never appears in the trips API. Mate never starts a trip itself. The client starts it by sending the `tripId` from the `trip-plan` part to `POST /api/trips/{id}/start`. The word "here" can stand for the start, a stop or the destination.

I keep the numbers in code, not in the model. Stop estimates come from a fixed table in code, and the code works out arrival times from the server's clock and the offset in `now`. The model passes place ids, never coordinates. Each turn is limited to 25 seconds, 6 model calls and 8 provider calls (set in `modules/agent`). Every model call must end in a tool call. If the model answers in words alone, the server asks it once more, and then the turn fails.

`AI_PROVIDER` picks the AI vendor: `gemini` (the default) or `openai`. The server uses only that vendor's key. Without that key, the app still runs, but chat answers `503 CHAT_UNAVAILABLE`.

To use Gemini, set `GEMINI_API_KEY` in `backend/.env`. You can also set `GEMINI_MODEL`, which defaults to `gemini-3.5-flash-lite`. To use OpenAI, set `AI_PROVIDER=openai` and `OPENAI_API_KEY`, and optionally `OPENAI_MODEL` (default `gpt-6-luna`). The `chat_messages` and `agent_runs` tables come from the same `npm run migrate` you ran during setup.

To check the actual models, run `npm run smoke:llm`. For each vendor whose key is set, the model asks for a tool, gets a made-up result, and then answers.

Each turn that reaches the model adds one row to `agent_runs`. The row has the model, the prompt version, the number of model calls, each tool's name with its success and time, tokens, latency and outcome. It holds no message text and no places, and if writing it fails, the chat still works.

The model sees the last 10 messages. It has 10 seconds to start answering and 30 seconds to finish. A reply that fails or is stopped isn't saved.

Messages stay in Postgres until the person deletes them with "Start over" or "Delete my data", and nothing expires them yet. The server asks OpenAI not to store them as responses (`store: false`). On Gemini's free tier, Google uses what you send to improve its products, so don't send actual personal data through it.

## Evaluation

The 14 single-message cases in `src/eval/` check what Mate does: the card, the saved trip and the tool calls. They don't check the wording.

- `npm test` runs them against a fake model, where a right answer passes and a wrong one fails.
- `npm run eval` runs them against the actual models, 5 times each on `gemini-3.5-flash-lite` and `gpt-6-luna`, with Google, the clock and storage faked. It needs `GEMINI_API_KEY` and `OPENAI_API_KEY`, costs money, and writes [`docs/evaluation/results.md`](../docs/evaluation/results.md) and `results.json`. It waits 5 seconds between runs (`EVAL_PAUSE_MS`), so a rate limit is less likely to count against a model.
- `npm run eval -- --fake` checks the wiring without calling a model.
- Use `EVAL_MODELS`, `EVAL_RUNS` and `EVAL_CASES` (for example `1,2`) to narrow a run. A narrowed run is written to `docs/evaluation/partial.md` and never overwrites the full report.

## Logging

The server logs with [pino](https://getpino.io), which writes JSON lines to stdout, where Vercel collects them. I build the logger once in `deps.ts` and pass it in, and no code logs through a global.

Each request writes one log line with `reqId`, `method`, `route` (the pattern, such as `/api/trips/:id`), `status` and `ms`. Every response has an `X-Request-Id` header. The server reuses the caller's own id if it is at most 64 letters, digits, `.`, `_` or `-`, and makes a new one otherwise. Errors logged while handling a request carry the same `reqId`. Unexpected errors (500) are logged with only their type, code and stack frames, never the message, and the client only sees `INTERNAL`.

The server never logs request or response bodies, because they hold places and positions. It never logs headers or any `key` query value either. As a fallback, it also blanks out the Authorization, cookie and `X-Goog-Api-Key` headers.

`LOG_LEVEL` sets how much gets logged: `info` by default, or `debug`, `warn`, `silent` and the other pino levels. `LOG_PRETTY=true` prints readable lines, for local dev only. It needs the `pino-pretty` dev dependency, so leave it off in production.

## Routes come from Google

Every route comes from the Google Routes API (`computeRoutes`), with actual roads, steps and minutes. I didn't build a mock provider for the running server, though the tests and the eval use fake providers. The server won't start without `GOOGLE_MAPS_API_KEY`, and when Google fails, the server reports it (`502`/`503`/`504`) and never fakes a route.

To get the server key, create an API key in Google Cloud Console **separate from the browser key**. Restrict it to the **Routes API**, **Places API (New)** and **Geocoding API** only (no Maps JavaScript), and set a daily quota cap for Routes. Put it in `backend/.env` as `GOOGLE_MAPS_API_KEY`, with no `VITE_` prefix, and never commit `.env`. `ROUTE_TRAFFIC=true` turns on traffic-aware durations, which cost more per call. It's off by default.

To test it end to end, run `npm run smoke:google`. It routes one St. John's trip with a stop and prints legs and steps with `source: google`. It also checks that every step's `pathIndex` lies inside the path and never goes backwards.

Route previews are limited to 30 requests a minute per user, on top of the general limit of 100. Chat messages and new trips (starts included) are limited to 20 a minute each.
