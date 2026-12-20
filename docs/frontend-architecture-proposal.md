# Frontend architecture proposal

Status: proposal, nothing here is implemented yet. Written for Mirza to review.
Scope: the folder structure of `frontend/src`, and whether it is ready for three planned features: API integration, a chat bot, and generative UI (the "start trip" suggestion).
Section 7 explains why each part is proposed, what it costs, and what is deliberately left out.

## 1. Where we are today

### What is good

- Feature folders (`chat`, `map`, `nav`, `trip`), primitives in `components/ui`, cross-feature hooks in `hooks/`, non-React helpers in `lib/`.
- `nav` and `trip` no longer import each other. Shared pieces (`StepTimeline`, `TripStats`) live in `components/shared/`.
- Mock data sits next to the interface it implements (`TripService`, `ChatAgent`), so a real service can replace it without UI changes.
- `TripCard` is presentational: it takes data and a `footer` slot and owns no actions.

### What is wrong

1. **`trip/` is a 25-file junk drawer.** It mixes four things: the Add Trip form (`AddTripForm`, `FromField`, `StopsEditor`, `Field`, `PlaceInput`, `TimePicker`, `use-places`, `use-trip-draft`, `form-style`, `place-validation`), History (`TripHistory`, `TripList`, `TripDetail`, `use-trip-history`, `use-sentinel`), the shared trip core (`TripCard`, `RouteSummary`, `types`, `tripService`, `mockTripService`, `time`, `place`, `use-has-passed`) and the route screens (`TripStates`).
2. **Loose files in `components/` root.** `LocateMeButton`, `LocationControls`, `LocationNotice`, `MapControls`, `ZoomButtons` are map controls. `StateMessage` is shared. `OfflineNotice` is app-level. `wheel-picker.tsx` is a UI primitive wrapper.
3. **`lib/` depends on `components/`.** `lib/route.ts` imports `RouteLeg` from `components/trip/types`. A library must never import from components.
4. **Duplicated utilities.** `formatClock` (`nav/tripProgress.ts`) is identical to `fmtTime` (`trip/time.ts`). `formatDuration` and `formatDistance` live in `nav` but are not driving-specific.
5. **Inconsistent hook file names.** `use-places.ts` (kebab) in features, `useCurrentLocation.ts` (camel) in `hooks/`.
6. **Single-file folders.** `panel/` and `route/` hold one file each, and `route/` is easily confused with `lib/route`.
7. **`App.tsx` (about 190 lines) does orchestration:** starting a trip, history save, repeat-trip logic.

## 2. Readiness for the three planned features

### 2.1 API integration

The seam exists: `TripService` is an interface with a mock. What is missing is the layer under it.

- **No `api/` layer.** There is no fetch client (base URL, auth, errors, abort, retry) and no place for server response types that is separate from our own types. A server change would leak straight into components.
- **Domain types live inside a component folder** (`components/trip/types.ts`), and `lib` imports them. Types need to sit below components.
- **Data fetching is hand-rolled.** `useTripHistory` does its own paging and caching. Once the backend contract is known, either keep it or adopt a data-fetching library such as TanStack Query. Decide then, not now.
- **Choosing mock or real** should happen in one config place, not scattered imports of `mockTripService`.

### 2.2 Chat bot

The contract is too thin for a real bot.

- `ChatAgent.send(message)` returns one finished reply (`AgentReply`). A real bot needs streaming text, a stop button, retry, a conversation or session id, and history carried between turns.
- `ChatMessage` is only `text` plus an optional `tripPlan`. It cannot grow.
- `useChat` calls `onRoute` to draw the map, so the chat hook is coupled to the map.

### 2.3 Generative UI (the "start trip" suggestion)

This is the biggest gap.

- `MateChat` hard-codes `m.tripPlan && TripCard`. Every new suggestion type (place list, fuel stop, confirmation) would mean editing `MateChat`.
- `TripPlan` carries a full `Route` with its path. A real agent will not produce that. It should return a plan spec (places and times) and the app should resolve the route through `TripService`.
- The card is wired to `onStartTrip(route)`, and `useChat` separately calls `onRoute`. These are two ad-hoc couplings that should become one intent handler.
- Model output is untrusted. It must be validated before it reaches a component.
- `TripCard` is already shaped right for a generated block: data in, `footer` slot, no actions of its own.

## 3. Proposed target structure

Moderate, not a big-bang rewrite. Existing `components/` stays; new layers sit beside it.

```
src/
  domain/                    Types only, no React. Trip, Route, RouteLeg, Place, chat message and parts.
  api/                       client.ts, errors.ts, dto/ (server shapes), mappers/ (dto to domain)
  services/                  trip-service.ts (interface), mock-trip-service.ts, http-trip-service.ts,
                             index.ts (the one place that picks mock or http)
  lib/                       Framework-agnostic helpers: utils, geo, format.ts (time, distance, duration)
  hooks/                     Cross-feature hooks, kebab-case file names
  components/
    ui/                      shadcn primitives (+ wheel-picker, delete-button, sonner)
    shared/                  StepTimeline, TripStats, StateMessage, Panel, PlaceBadge
    map/                     Map, route layer, markers, and the map controls (locate, zoom, notices)
    nav/                     Driving screen and its parts
    trip/
      card/                  TripCard, RouteSummary, use-has-passed
      add/                   Add Trip form, panel, PlaceInput, TimePicker, use-places, use-trip-draft
      history/               History panel, list, detail, use-trip-history, use-sentinel
    chat/
      MateChat.tsx, use-chat.ts
      agent/                 agent.ts (interface), mock-agent.ts, http-agent.ts (streaming)
      blocks/                registry.ts, MessageParts.tsx, TextBlock.tsx, TripPlanBlock.tsx
  App.tsx                    Composition only, orchestration moves to hooks
```

Rules that keep it clean:

- Dependencies point down: `components` to `services` and `hooks`, to `api`, to `domain`. Never the reverse.
- Features do not import each other, except through `shared/` and `domain/`. The one allowed exception is `chat/blocks`, which composes other features' presentational components.
- Only `services/index.ts` knows whether a service is mock or real.

## 4. How the chat and generative UI should work

Illustrative sketches only, not final code.

### Message model: parts, not one special field

```ts
type MessagePart =
  | { type: "text"; text: string }
  | { type: "trip-plan"; plan: TripPlanSpec }
  // later: | { type: "place-list"; ... } | { type: "confirm"; ... }

interface ChatMessage {
  id: string
  role: "mate" | "user"
  parts: MessagePart[]
}
```

### Plan spec instead of a full route

```ts
interface TripPlanSpec {
  stops: string[]         // places, in order
  destination: string
  departAt?: string       // ISO time
  arriveBy?: string
}
```

The app turns a spec into a route with `TripService.getDrivingRoute`.

### Registry: part type to component

```ts
const blocks = {
  "text": TextBlock,
  "trip-plan": TripPlanBlock,
} satisfies Record<MessagePart["type"], Component>
```

`MessageParts` loops over `message.parts` and renders each through the registry. An unknown type falls back to text. Adding a suggestion type means adding one block and one registry line, with no edit to `MateChat`.

### Intents: blocks report, the app decides

```ts
type ChatIntent =
  | { type: "start-trip"; plan: TripPlanSpec }
  | { type: "preview-trip"; plan: TripPlanSpec }

// MateChat receives one handler: onIntent(intent)
```

This replaces `onStartTrip(route)` and `onRoute(route)`. `App` decides what a start-trip intent does.

### Validation at the boundary

Validate the agent's output with a schema check (for example Zod) before parts reach the registry. Reject or downgrade anything malformed to plain text.

### Agent interface for a real bot

```ts
interface ChatAgent {
  send(input: { conversationId: string; message: string; signal: AbortSignal }): AsyncIterable<AgentEvent>
  greeting: string
  suggestions: string[]
}
// AgentEvent: { type: "text-delta", text } | { type: "part", part } | { type: "done" } | { type: "error", message }
```

The mock implements the same interface, so the UI never knows the difference.

## 5. Migration plan

Each step is its own branch and worktree off `develop`, merged to `develop` when the type check, `oxlint` and the production build pass. Pure moves and import updates change no behavior unless stated.

1. **Domain types out of components.** Create `src/domain/`, move `Trip`, `Route`, `RouteLeg`, `Place` types there. `lib` and `components` import from it. Fixes the `lib` to `components` violation.
2. **Utilities in one place.** `lib/format.ts` for time, duration and distance. Remove the duplicates (`formatClock`, `formatDuration`, `formatDistance`, `fmtTime`).
3. **Split `trip/`.** Into `card/`, `add/`, `history/`, and move the loose root files into `map/`, `shared/`, `ui/`. Fold `panel/` and `route/` into `shared/`.
4. **Hook file names.** One naming convention (kebab-case).
5. **Services and API layer.** `services/` with a single mock-or-http switch, then `api/` with the client, errors and mappers. Needs the backend contract.
6. **Chat restructure.** Parts model, block registry, intent handler, streaming agent interface, schema validation. This is the first step that changes behavior.
7. **`App.tsx` split.** Move the trip-starting, history and repeat logic into hooks, last.

Steps 1 to 4 are safe moves. Steps 5 and 6 depend on the answers below.

## 6. Open questions

- **Transport for the bot:** server-sent events or websocket (streaming), or a single JSON response? Assumed streaming.
- **Trip suggestions:** will the model return structured JSON for a plan (recommended), or text we would have to parse?
- **Data fetching:** keep the hand-written hooks or adopt TanStack Query once the API exists?
- **Trip title format:** History list rows and the panel header say "from to to", while the detail card shows the trip name. Which one everywhere?
- **Validation library:** is adding Zod acceptable when step 6 arrives?

## 7. Why I am proposing this

### The one-sentence reason

The three planned features (API, chat bot, generative UI) each touch the app's foundations, and today those foundations are in the wrong place or missing. Fixing the foundations first is cheap now and expensive once the features are built on top of them.

### Why now, and not later

- **The app is small.** About 70 source files, one developer, mock data everywhere. Moving a file today costs a few minutes and the compiler checks the result. After a real API and a chat bot exist, the same moves touch live behavior and need real testing.
- **Mistakes in structure compound.** A feature built on a wrong boundary gets copied by the next feature. `trip/` already shows this: it grew one file at a time into 25 files with four unrelated jobs, because nothing told us when to split.
- **The mock phase is the cheapest time to change contracts.** `ChatAgent` and `TripService` have only mock implementations. Changing their shape now breaks nothing real. After a backend exists, every change is a coordinated change.

### Why each change

| Change | Reason | What goes wrong without it |
| --- | --- | --- |
| Domain types into `src/domain/` | `lib/route.ts` imports from `components/trip/types`, so a library depends on UI code. The API layer will need the same types. | Circular or upside-down dependencies. The API layer would have to import from a component folder. |
| `api/` layer (client, errors, response types, mappers) | Today nothing sits between the UI and a server. | Server response shapes leak into components, so every backend change ripples through the UI. Error handling, auth and retry get re-invented per screen. |
| One place that picks mock or real service | Swapping should be a single edit. | Imports of `mockTripService` scattered around, and a half-mock app that is hard to reason about. |
| Message parts model and block registry | `MateChat` hard-codes `m.tripPlan && TripCard`. | Every new kind of suggestion means editing `MateChat`. The chat component becomes the place where every feature meets, and it grows without limit. |
| Intents instead of callbacks | The card's button calls `onStartTrip(route)` and `useChat` separately calls `onRoute`. | Each block invents its own callback. The app cannot tell what the bot is asking for, and the chat stays coupled to the map. |
| Plan spec instead of a full route in `TripPlan` | A real agent will not produce a route with its map path. | The mock works, the real thing does not, and the integration needs a rewrite at the worst moment. |
| Schema validation of agent output | Model output is untrusted and can be malformed or contain unexpected types. | A bad reply crashes the UI or renders garbage. With a fallback to plain text, the worst case is a plain message. |
| Streaming agent interface with abort | Users expect text to appear as it is written and to be able to stop it. | The first real bot works, but only as a long blocking wait, and adding streaming later changes every consumer. |
| Split `trip/` into `card/`, `add/`, `history/` | 25 files, four jobs. | New contributors (and future me) cannot find things, and unrelated features start importing each other's internals. |
| Move loose root files and single-file folders | Related files should sit together. Map controls are in the root, map code is in `map/`. | Small, but it means every search starts with "where would this be?" |
| One `lib/format.ts` | `formatClock` and `fmtTime` are identical code in two folders. | Two copies drift apart. A locale fix in one is missed in the other, which has already happened once (the `en-US` date). |
| One hook naming convention | `use-places.ts` and `useCurrentLocation.ts` follow different rules. | Minor, but inconsistency makes people guess. |
| Split `App.tsx` last | It holds trip-starting, history and repeat logic. | It becomes the dumping ground for chat and API orchestration too. |

### Why this order

1. **Domain types first**, because the API layer and the chat model both depend on them. Every later step is easier once the types live below the UI.
2. **Utilities and folder splits next**, because they are pure moves the compiler checks, and they make steps 5 and 6 easier to read.
3. **Services and chat last**, because they change behavior and depend on backend answers I do not have yet (streaming or not, structured plan or text).

### What this costs

- **More files and more indirection.** A registry and an intent handler are more code than `m.tripPlan && TripCard`. That is the price of not editing `MateChat` for every new block. If you only ever have one kind of suggestion, this is over-engineered, and the simple version is the right one.
- **Time with no visible feature.** Steps 1 to 4 add nothing the user can see.
- **A migration period** where some code follows the old layout and some the new. Doing it in small branches keeps each one reviewable.

### What I am deliberately not proposing

- **No rewrite and no big-bang move.** Each step is small and shipped on its own.
- **No state-management library, router or form library.** Nothing in the code needs one yet.
- **No TanStack Query yet.** It may be right once the API exists, but choosing it before knowing the backend contract would be guessing.
- **No new top-level `features/` folder tree.** It is a valid layout, but renaming everything buys little over `components/` with sub-folders and the dependency rules in section 3.
- **No tests or test runner as part of this.** They would help, especially for the time logic, but they are a separate decision.

### Where I could be wrong

- **The streaming assumption.** If the bot replies with one JSON response, the agent interface in section 4 is more than needed.
- **Generative UI scope.** If "start trip suggestion" is the only generated block you ever want, a registry is not worth it, and I would keep `m.tripPlan` and only add the intent handler.
- **`domain/` as a separate folder.** For an app this size, putting types in `lib/` could be enough. I prefer `domain/` because it names the rule (types, no React), but it is a taste call.

### How to tell if it is working

- No file under `lib/` or `domain/` imports from `components/`.
- Adding a new chat suggestion type touches one new block file and one registry line.
- Replacing a mock with a real service is a one-line change in `services/index.ts`.
- `trip/` sub-folders can each be explained in one sentence.
