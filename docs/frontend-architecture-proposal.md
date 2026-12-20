# Frontend architecture proposal

Status: proposal, nothing here is implemented yet. Reviewed and re-scoped (see "Review notes" at the end).
Scope: what the frontend needs so the AI agent, the API and a generated "start trip" suggestion can be plugged in, and what to leave alone.

## 0. Constraints that drive the plan

- This is a 5-day take-home. The assessment rewards a working AI agent (tool calls, validation, retries, prompt-injection security, tests, docs) far more than frontend polish.
- The backend exists only as a scaffold (Express, zod, pg, a health route). The agent loop has not started and is the critical path.
- So the rule for every item below is: does it make the agent/API integration cheaper or safer? If not, it is deferred.

## 1. Where we are today (verified against the code)

### What is good

- Feature folders (`chat`, `map`, `nav`, `trip`), primitives in `components/ui`, cross-feature hooks in `hooks/`, non-React helpers in `lib/`.
- `nav` and `trip` no longer import each other; shared pieces live in `components/shared/`.
- Mock data sits next to the interface it implements (`TripService`, `ChatAgent`).
- `TripCard` is presentational (data plus a `footer` slot).
- `TripRequest` (`from`, `to`, `stops`, `arriveBy`) already exists and is exactly what an agent should output as a plan. We do not need a new "plan spec" type.

### What is wrong

| # | Finding | Verified | Matters for the agent? |
| --- | --- | --- | --- |
| 1 | `lib/route.ts` imports `RouteLeg` from `components/trip/types` | yes | Yes, small. The API layer and validators need types below the UI. |
| 2 | `TripPlan` carries a full `Route` with path; `useChat` calls `onRoute`, the card calls `onStartTrip(route)` | yes (`chat/types.ts`, `use-chat.ts`, `MateChat.tsx`) | **Yes, the biggest one.** A real agent returns places and a time, not a map path. |
| 3 | `ChatAgent.send(message)` returns one finished `AgentReply`, no conversation id, no abort | yes | Yes. Needs `conversationId` and an `AbortSignal`. |
| 4 | Any thrown error becomes "Mate couldn't answer" with no retry | yes (`use-chat.ts`) | Yes, small. Needs a retry action. |
| 5 | `formatClock` (`nav/tripProgress.ts`) duplicates `fmtTime` (`trip/time.ts`); `formatDuration`/`formatDistance` live in `nav` | yes | No. Cosmetic. |
| 6 | `trip/` has 26 files mixing four jobs | yes | No. |
| 7 | Loose root files, single-file `panel/` and `route/`, mixed hook file naming | yes | No. |
| 8 | `App.tsx` is 189 lines of orchestration | yes | No. |
| 9 | No tests, no test runner in the frontend | yes | Yes, for the rubric. See section 5. |

## 2. What the agent integration actually needs

### 2.1 Where the agent lives

The agent loop (LLM call, tool calls, validation, retries, prompt-injection defenses) belongs in the **backend**. The frontend only talks to one endpoint, for example `POST /api/chat`. The frontend must never hold an LLM key or run tools. This is also where most of the rubric points are, so frontend work must not delay it.

### 2.2 API layer: small, not a framework

One file `api/client.ts`: base URL from env, JSON in and out, `AbortSignal`, a typed `ApiError`, and a timeout. No retry in the client for non-idempotent calls. Retries of LLM and tool calls are a backend concern.

`services/index.ts` is the single place that picks mock or http, so swapping is one edit. DTO-to-domain mapper folders are not needed until a server shape differs from our types; add a mapper then.

### 2.3 Chat contract

Keep it simple. Streaming is deferred (see section 6): a tool-using agent returns after its tool calls finish, so one JSON response is the honest first version and the mock already behaves that way.

```ts
interface ChatAgent {
  send(input: { conversationId: string; message: string; signal?: AbortSignal }): Promise<AgentReply>
  greeting: string
  suggestions: string[]
}

type MessagePart =
  | { type: "text"; text: string }
  | { type: "trip-plan"; request: TripRequest; departAt?: string } // ISO

interface AgentReply { parts: MessagePart[] }
```

- Messages become a list of `parts`, replacing `text` plus an optional `tripPlan`. This is a cheap change and matches how tool results come back. Rendering is a plain `switch (part.type)` in `MateChat`; no registry. Add a registry only when a third block type exists.
- The plan is a `TripRequest`. The app resolves it into a route with `TripService.getDrivingRoute(request)`, the same call the Add Trip form already uses. The model never supplies coordinates or a path.
- `useChat` stops calling `onRoute`. The trip-plan block calls one callback, `onStartTrip(request, departAt)`, and `App` resolves and starts it. A map preview, if wanted, is `App` reacting to that.
- Retry: `useChat` keeps the last failed message and exposes `retry()`.

### 2.4 Untrusted model output (security)

- **Validate on the server first.** The backend validates every tool-call argument and the final reply with zod (already a backend dependency) and rejects or repairs it before sending. That is where the "validation" rubric item lives.
- **The frontend does a light second check** on the reply it receives: a small hand-written type guard for `MessagePart` (about 20 lines). Unknown or malformed parts degrade to a text part. Do not add zod to the frontend just for this; if the schema must be shared later, extract it from the backend then.
- **Render text as text.** Message text is rendered by React, which escapes it. Do not introduce `dangerouslySetInnerHTML` or a markdown renderer that allows raw HTML or arbitrary links for model output.
- **The model can only suggest.** A `trip-plan` part never starts anything by itself; the user presses "Start trip". Place names from the model are resolved by our own routing service, not trusted as coordinates.
- Place names in a plan are untrusted input to the routing service and must be validated there (length, character set), like any form input.

### 2.5 Data fetching

Keep the hand-written `useTripHistory`. No TanStack Query. History is the only paged list and it works.

## 3. Target changes (only the ones that pay off)

```
src/
  domain/    Trip, Route, RouteLeg, RoutePoint, TripRequest, chat MessagePart. Types only, no React.
  api/       client.ts, errors.ts
  services/  trip-service.ts, mock-trip-service.ts, http-trip-service.ts, index.ts (mock or http)
  components/chat/agent/   agent.ts (interface), mock-agent.ts, http-agent.ts
  ...everything else stays where it is
```

Rules:

- Dependencies point down: `components` to `services` and `hooks`, to `api`, to `domain`. Never the reverse.
- Only `services/index.ts` knows whether a service is mock or real.

## 4. Plan, in order, with time boxes

Each step is its own branch and worktree off `develop`, merged to `develop` when `npx tsc -b`, `npx oxlint` (zero warnings) and `npm run build` pass.

Do now, in parallel with the backend agent work:

1. **Domain types out of components** (about 1 hour). Create `src/domain/`, move the types, fix the `lib` to `components` import. Pure move.
2. **Chat contract** (about half a day, **after the backend reply shape is agreed**): `parts`, `TripRequest` plan, `conversationId`, `AbortSignal`, `retry()`, type guard. Mock agent updated to the new shape. This is the first behavior change.
3. **Services switch and `api/client.ts`** (about 2 hours). `http-agent.ts` posts to `/api/chat`; `http-trip-service.ts` only if the backend implements trips.
4. **Frontend tests** (about 2 hours): see section 5.

Do only if time remains after the agent, tests and README are done:

5. Utilities in one `lib/format.ts` (removes the `formatClock`/`fmtTime` duplicate).
6. Split `trip/` into `card/`, `add/`, `history/`; move loose root files; fold `panel/` and `route/` into `shared/`; hook naming.
7. `App.tsx` split into hooks.

Steps 5 to 7 change no behavior and improve no rubric item; they are cleanup, safe to skip.

## 5. Tests

The earlier draft excluded tests. For this assessment that is wrong. Add `vitest` (one dev dependency, no config beyond Vite's) and test only logic with real risk:

- The `MessagePart` type guard: valid, malformed and unknown parts, and a prompt-injection-style string rendered as text.
- `useChat`: success, error then `retry()`, abort, no double send while pending.
- The time helpers in `trip/time.ts` (depart, arrive, scheduled vs now), since a bug there is silent.

No component snapshot tests, no browser test runner.

## 6. Deliberately deferred or not proposed

- **Block registry.** One real block type exists. A `switch` is enough; revisit at the third type.
- **Streaming (SSE or websocket), `AsyncIterable<AgentEvent>`.** A tool-calling agent mostly waits on tools; streaming adds backend and frontend complexity for little rubric value. Revisit only if time remains. The `parts` model and `AbortSignal` do not block it.
- **Intent union (`ChatIntent`).** With one block type a single callback is enough.
- **TanStack Query, state library, router, form library.** Nothing needs them.
- **Zod on the frontend.** The server validates; the client does a cheap type guard.
- **DTO and mapper folders, `features/` tree, big folder renames.** Only add a mapper when a server shape actually differs from the domain type.
- **Accessibility work.** Parked by decision.

## 7. Open questions

- **Reply shape:** will the backend return `{ parts }` as in section 2.3? This must be agreed before step 2, and ideally written once as a zod schema in the backend and a matching TypeScript type here.
- **Conversation state:** does the server keep history by `conversationId` (recommended: smaller requests, and the server controls what the model sees), or does the client resend it?
- **Trip title format:** History rows and panel header say "from to to"; the detail card shows the trip name. Which one everywhere?

## 8. How to tell it is working

- No file under `lib/` or `domain/` imports from `components/`.
- The mock agent and the HTTP agent are interchangeable via `services/index.ts`.
- A malformed or hostile agent reply produces a plain text message, never a crash or a started trip.
- Tests for the type guard, `useChat` and the time helpers run with one command.

## Review notes

Reviewed by an independent staff-level pass against the code on `develop`. What changed and why:

- **Re-scoped to the assessment.** Added section 0. The first draft was a general architecture cleanup; the rubric rewards the agent, validation, security, tests and docs, so each item is now judged by whether it helps the agent/API integration.
- **Verified claims.** All "what is wrong" facts checked out (`lib/route.ts` import, duplicate `formatClock`/`fmtTime`, hard-coded `m.tripPlan`, `onRoute` plus `onStartTrip`, no abort or retry). Corrections: `trip/` has 26 files, not 25; the backend is a scaffold with zod already installed, so the "is Zod acceptable?" question was moot for the server.
- **Found a duplicate type.** The draft invented `TripPlanSpec`. `TripRequest` already exists and does the job (and `getDrivingRoute` already takes it), so the plan uses it.
- **Cut or deferred:** the block registry, streaming and `AsyncIterable` events, the intent union, DTO/mapper folders, frontend zod, and TanStack. Each is real engineering but costs days the agent needs.
- **Demoted to optional:** splitting `trip/`, moving loose files, hook renames, `lib/format.ts` and the `App.tsx` split. They improve tidiness, not the rubric.
- **Kept and promoted:** domain types, plan as `TripRequest` instead of a full route, one callback instead of two, `conversationId` and `AbortSignal`, retry, one mock-or-http switch.
- **Added:** a security section (server-side validation as the real defense, light client guard, render text as text, the model only suggests, user presses Start) and a tests section. The draft said "no tests", which contradicts the rubric.
- **Moved the agent to the backend explicitly,** with the frontend limited to one endpoint.
- **Removed** the long "why now" justification table; it argued for the cleanup work that is now optional.
