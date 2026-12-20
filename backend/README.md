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
| GET | `/api/trips?limit=&cursor=` | History, newest first, no paths |
| GET | `/api/trips/:id` | Full trip: legs, steps, path |
| PUT | `/api/trips/:id` | Replace the plan (stops, start, destination, arrive time). Only `in_progress` trips |
| PATCH | `/api/trips/:id` | Change `name` or `status` |
| POST | `/api/trips/:id/stops/:stopId/arrive` | Mark a stop reached |
| DELETE | `/api/trips/:id` | Soft delete |
| POST | `/api/trips/:id/restore` | Undo a delete |

Errors always look like `{ "error": { "code", "message", "details?" } }`.
Route computation is a **mock** (`src/services/mockRouteProvider.ts`) until the Google provider is added.
