# Waymate architecture: the app and its trip-planning agent

*Architecture overview, presented by Mirza. Code as of December 24, 2026 (prompt agent-8).*

## 1. Summary

Mate is the trip planner inside Waymate. A driver says where they want to go, and Mate turns that into an actual trip, with actual places, drive times and a check on whether they will arrive on time. Mate can't start the trip itself. Only the driver can press Start, so the driver always has the last word.

Once the driver presses Start, the app guides the drive turn by turn with live GPS, and it finds a new route when the driver leaves the planned one.

I built Mate around one idea: **the AI chooses, the code decides.** The AI model reads the request and picks the next step. Anything that must be right every time stays in ordinary code: where to search, routing, reading times, time maths, what is still missing, when the trip card shows, and saving.

## 2. What the agent does

Planning a drive with stops is fiddly on a phone and impossible while driving, so I replaced the usual form with a short chat and a few taps. Mate plans one trip: a start, a destination, any stops, and a time to leave or to arrive by, today or on any later day.

Here is a typical conversation:

1. The driver types "Avalon Mall by 3, coffee on the way." There is only one clear Avalon Mall, so Mate saves it, then offers up to 5 coffee shops along the drive.
2. The driver taps one. Code has read "by 3" as 3 pm and counts 15 minutes for the stop, because the driver did not say how long.
3. The trip card shows when to leave, the stops, and whether the driver will arrive on time. Pressing Start turns the plan into a live trip.

Each step takes one tap or a short reply, because the driver may be at the wheel.

## 3. Architecture at a glance

Waymate is a React web app, one Express API and a Postgres database. The API reaches Google and the LLM (the large language model behind Mate) only through adapters, which are small wrappers that put each outside service behind a common interface. The browser talks to Google directly only for the map and for address lookups. Section 4 looks inside Mate, the agent module.

```mermaid
flowchart LR
  Driver(["Driver"])

  subgraph FE["Frontend"]
    Web["React+Vite Web App"]
  end

  subgraph BE["Backend"]
    Core["Shared core"]
    subgraph MOD["Feature modules"]
      Agent["Mate agent (chat over SSE)"]
      Trips["Trips"]
      PR["Places and routing"]
    end
    subgraph ADP["Provider adapters"]
      direction TB
      PlaceA["Place"] ~~~ RouteA["Route"] ~~~ LlmA["LLM"]
    end
  end

  subgraph DATA["Data"]
    DB[("PostgreSQL<br/>users, trips, trip_stops,<br/>chat_messages, agent_runs")]
  end

  subgraph OUT["Outside services"]
    Google["Google Maps Platform<br/>Places and Routes"]
    LLM["LLM<br/>Gemini (default) or OpenAI"]
  end

  Driver --> Web
  Web -- "REST and SSE" --> Core
  Web -- "map, addresses (browser key)" --> Google
  Core --> MOD
  Agent -. "trip drafts, via a shared port" .-> Trips
  MOD --> DB
  MOD --> ADP
  ADP -- "server keys" ---> OUT

  classDef person fill:#FFFFFF,stroke:#9E9E9E,color:#212121
  classDef fe fill:#EDE7F6,stroke:#5E35B1,color:#311B92
  classDef be fill:#ECEFF1,stroke:#546E7A,color:#263238
  classDef agent fill:#E6F2EE,stroke:#0B5E48,color:#063D2F
  classDef trips fill:#FBF1DC,stroke:#C48A1C,color:#6B4A0C
  classDef data fill:#FCE4EC,stroke:#AD1457,color:#560027
  classDef google fill:#E8F0FE,stroke:#4285F4,color:#174EA6
  classDef openai fill:#E7F6F2,stroke:#10A37F,color:#0B5E49
  class Driver person
  class Web fe
  class Core be
  class Agent agent
  class Trips trips
  class DB data
  class Google,PlaceA,RouteA,PR google
  class LLM,LlmA openai
  style MOD fill:#FDFBF2,stroke:#0B5E48
  style ADP fill:#F5F7F8,stroke:#546E7A
```

| Building block | Responsibility | Technology | Talks to |
| --- | --- | --- | --- |
| **Frontend** | | | |
| React+Vite Web App | The driver's interface: plan by chat or form, review past trips, drive with live GPS | React, Vite, Google Maps JavaScript API | Express API (REST and SSE); Google, for the map and address lookups |
| **Backend** (Express API) | | | |
| Shared core | Demo login, rate limits, errors, logging, API docs | Express middleware, zod, OpenAPI | Every feature module |
| *Feature modules* | | | |
| Mate agent | Turns a chat message into a validated trip plan through a bounded tool loop. Owns its chat data | TypeScript, zod | Trips (through a shared port), adapters, Postgres |
| Trips | Owns trip state: create, list, edit, start, reroute and delete | TypeScript, Kysely | Postgres, route adapter |
| Places and routing | Place search and route previews over HTTP | TypeScript | Place and route adapters |
| Provider adapters | Place, Route and LLM interfaces (ports), and their Google, Gemini and OpenAI implementations (adapters), with timeouts and retries | Google REST APIs via `fetch` (no Google SDK), Gemini SDK (`@google/genai`), OpenAI SDK (`openai`) | Google Maps Platform, Gemini or OpenAI |
| **Data** | | | |
| PostgreSQL | Users, trips and stops, chat history, and a per-turn run log ([schema](backend/README.md#tables)) | PostgreSQL 17 locally, Supabase in production | |
| **Outside services** | | | |
| Google Maps Platform | Places and routes for the server; the map and address lookups for the browser | Places API (New), Routes API, Maps JavaScript API, Geocoding API | Called by the adapters (server key) and the web app (browser key) |
| LLM | Runs Mate: reads the turn and picks the next tool call | Gemini (default) or OpenAI | Called by the LLM adapter |

Architectural rules that hold across the system:

- **One composition root.** `createApp(deps)` wires every module; `deps.ts` builds the real dependencies, and tests pass in fakes.
- **Isolated features.** Modules never import each other, which 9 dependency-cruiser rules enforce. The agent reaches trips only through a shared port.
- **Secrets stay server-side.** Only the server holds the Google and AI keys; the browser has its own restricted map key.

## 4. Agent architecture

Mate is one feature module with one rule: the AI chooses, the code decides. The model can act only through three tools. A tool is a function the model can ask the server to run, such as a place search. Code holds the trip, the place ids and every call to an outside service.

```mermaid
flowchart LR
  Screen["Chat screen"]
  subgraph AgentModule["Agent module"]
    direction LR
    Turn["One message"]
    Loop["Tool loop"]
    subgraph Tools["Three tools: the AI chooses"]
      direction TB
      Search["search_places<br/>find"]
      Update["update_trip<br/>save"]
      Reply["reply<br/>answer"]
    end
    subgraph Code["Shared code: the code decides"]
      direction TB
      Maps["Map calls"]
      Trip["Trip check"]
      Time["Time reader"]
      Ids["Place ids"]
    end
  end
  Google["Google Maps<br/>Places and Routes"]
  Model["LLM<br/>Gemini or OpenAI"]
  DB[("PostgreSQL<br/>trip drafts, chat, run log")]

  Screen -- "message, location, taps" --> Turn
  Turn -- "words and a card" --> Screen
  Turn --> Loop
  Turn -- "load, save, log" --> DB
  Loop -- "prompt, CONTEXT, results" --> Model
  Model -- "tool calls" --> Loop
  Loop --> Search
  Loop --> Update
  Loop --> Reply
  Search --> Maps
  Search --> Ids
  Update --> Trip
  Update --> Time
  Update --> Ids
  Reply --> Ids
  Trip --> Maps
  Maps --> Google

  classDef fe fill:#EDE7F6,stroke:#5E35B1,color:#311B92
  classDef agent fill:#E6F2EE,stroke:#0B5E48,color:#063D2F
  classDef data fill:#FCE4EC,stroke:#AD1457,color:#560027
  classDef google fill:#E8F0FE,stroke:#4285F4,color:#174EA6
  classDef openai fill:#E7F6F2,stroke:#10A37F,color:#0B5E49
  class Screen fe
  class Turn,Loop,Search,Update,Reply,Ids,Time,Trip,Maps agent
  class DB data
  class Google google
  class Model openai
  style AgentModule fill:#FDFBF2,stroke:#0B5E48
  style Tools fill:#F3F8F6,stroke:#0B5E48
  style Code fill:#F3F8F6,stroke:#0B5E48
```

| Block | What it does | Code |
| --- | --- | --- |
| Chat screen | Sends the message, the location if it is shared, and any place tapped on the last card. Shows the words and the card that come back | `frontend/src/components/chat/` |
| **Agent module** | | |
| One message | Runs one `POST /api/chat` (SSE): loads the last 10 messages and the draft, runs the loop, then saves the draft and the chat and logs the run. Only answered messages are saved | `agent.routes`, `agent.service`, `turn` |
| Tool loop | Asks the model what to do next, at most 6 times, and runs each tool call | `agent.loop`, `agent.prompts` |
| Three tools | One file each. Every call is checked against its schema, and an unknown field is refused. Appendix A has the detail | `tools/` |
| Place ids | Gives places short ids (p1, p2) for one message, so the model never sees coordinates | `placeRegistry` |
| Time reader | Turns the person's words into one exact moment, and a moment back into words for the model | `time` |
| Trip check | The one place that routes a trip, does its time maths, lists what is missing and builds the trip card | `trip`, `tripTimes` |
| Map calls | The agent's only way to Google: at most 12 calls a message, one retry, and never the same route twice | `maps` |
| **Outside the module** | | |
| LLM | Picks the next tool call. The adapter enforces the deadlines | `providers/gemini`, `providers/openai` |
| Google Maps | Finds places and works out routes, through the Place and Route adapters | `providers/google` |
| PostgreSQL | The draft is a `trips` row with status `draft`, reached through an interface in `shared/`. `chat_messages` holds the conversation, and `agent_runs` holds counts for each message, never text | `shared/tripDraft`, `conversationStore`, `runLog` |

### Model, prompt and tools

One setting, `AI_PROVIDER`, picks the vendor. Both adapters get the same parameters, listed below, and section 8 covers deadlines and retries.

| Setting | Gemini (default) | OpenAI |
| --- | --- | --- |
| Model | gemini-3.5-flash-lite (`GEMINI_MODEL`) | gpt-6-luna (`OPENAI_MODEL`) |
| API | Gemini API, streamed | Responses API, streamed, not asked to store the response (`store: false`) |
| Tool use | Forced every round (function calling mode ANY) | Forced every round (`tool_choice: required`) |
| Reasoning | Thinking level low | Reasoning effort low |
| Max output tokens | 1,000 | 1,000 |
| Temperature | Not set (vendor default) | Not set (vendor default) |

In plain terms, forced tool use means the vendor tells the model to answer every round with a tool call, not plain text. The low reasoning setting asks the model to keep its thinking step short. Max output tokens caps how much the model can write in one answer (a token is a short piece of a word). Temperature controls how much randomness goes into the model's output, and I leave it at each vendor's default.

The system prompt is the standing instruction sent to the model with every call. It is versioned, and the current version is agent-8. It has about 190 words, and the three tools add about 250 more. It holds only judgement calls, because rules with one right answer live in code (section 6). On later turns the model sees Mate's earlier words, but never old tool results.

Each tool's arguments are defined as a zod schema. Zod is a TypeScript library that describes the shape of data and checks it while the app runs, and the model receives the same definition as JSON Schema. Zod also checks the chat request from the browser and the three kinds of content a reply can hold: text, questions with places to tap, and the trip card.

| Tool | What the model sends | What code does |
| --- | --- | --- |
| `search_places` | What they called it, which part of the trip it is for, and accessible parking if they asked | Picks where to look, and says `one`, `several`, `far` or `none` with up to 5 places |
| `update_trip` | Only what changes: start, destination, stops, and times in the person's words | Checks everything, routes the trip, and returns the whole trip with its times and what it still needs |
| `reply` | The words, and one question for each thing it needs | Sends it, unless something is still open. Adds the trip card when the trip is ready |

[Appendix A](#appendix-a-the-three-tools) has each tool in detail: its description, input, output, architecture and flowchart.

## 5. One turn, step by step

Every message goes through the same pipeline: the server loads the trip, lets the model call tools within hard limits, then saves and logs.

```mermaid
sequenceDiagram
    participant P as Person (app)
    participant S as Chat API and agent
    participant DB as Postgres
    participant M as Model (Gemini or OpenAI)
    participant T as Tools
    participant G as Google Places and Routes

    P->>S: Message, location, time, places tapped
    S->>DB: Load last 10 messages + draft
    S->>G: Check the saved trip, if there is one
    S->>M: Prompt + CONTEXT line (trip, times, needs)
    loop Max 6 rounds, 25 s
        M->>T: Schema-checked tool call
        T->>G: Search or route (12 per message in all)
        T-->>M: Place ids, no coordinates
    end
    Note over P,S: Status lines show live
    M-->>S: reply ends the turn
    S->>DB: Save draft, then chat
    S->>DB: Log run (counts only)
    S-->>P: Words, and questions or the trip card
```

1. The server loads the last 10 messages and the trip draft.
2. If there is a trip, code checks it once up front, so Mate can answer "how long?" or "will I make it?" without a tool call.
3. Ahead of the person's message, the server adds one JSON line of facts, the CONTEXT line: the local time, whether the location is on, the places already known, what the person just tapped, and the trip with its drive.
4. The model must call a tool every round (section 8). The server checks each call, runs it and sends the result back. Searches for the start and the destination run before searches for stops, because stops are found along the route.
5. Status lines like "Searching for places…" appear live, streamed to the browser over SSE (server-sent events, a one-way stream from the server). `reply` ends the turn. If it forgot something, such as a choice between two malls, code sends it back once. When the trip is ready and Mate asks nothing, code puts the trip card under the words, so Mate can't promise a card that isn't there.
6. The server saves a turn only if Mate answered it, writing the draft first and then the chat. A failed turn saves nothing, so it is safe to resend the message. Every turn that reached the model, including failed ones, logs one `agent_runs` row of counts.

## 6. Design principles

Mate is a single tool-calling agent. The model reads the situation, calls a tool, reads the result and repeats until it calls a tool that ends the turn. I built this loop myself on the vendor SDKs, without an agent framework. Everything is deterministic except the model's choice of the next action, and five principles keep it that way.

1. **The LLM picks the action; the tools do the work.** The model is the policy, and the tools are typed, deterministic functions that check, apply and compute. `update_trip` takes only the changes: a field the model leaves out stays as it was, and a null clears it. Code works out the drive and the arrival time, and returns the whole trip with what it still needs. The model repeats those numbers and never computes its own.
2. **Ground every entity through tool output, by reference.** Mate can't make up a place, address, time or distance. Tool results return places as opaque ids (p1, p2) that point into a server-side place registry, never as coordinates, and code checks every id the model sends back. A new id only works from the next round, so the model can't guess an id before it has seen the result. When a search finds several places, or only far ones, code refuses to save one until the person has chosen.
3. **Keep state outside the context window.** The trip is persisted state, much like a checkpointer persists graph state, so the model never has to remember it. Each conversation has one draft, a `trips` row with status `draft`, and the server reloads it every turn. Short-term memory is the last 10 messages, and old tool results are never replayed, so stale observations can't steer a new decision. If the model loses track, the trip doesn't.
4. **Put deterministic logic in tools, not in the prompt.** If a decision has one right answer, it is code with a test, and the prompt keeps only judgement calls:
   - If no start is named, the trip starts where the person is. If no time is given, they leave now.
   - The model passes on "by 3" or "tomorrow at 9 am" as words. Code reads them into one exact moment on the person's clock, and says so when it can't. A time that has passed is asked again, and any later day works.
   - A stop is searched along the route, anything else around the start. Places within 50 km count as near. When there are none, code says `far`, and the person is asked first.
   - Code decides when a search is clear: one place, or one place whose name holds what they asked for.
   - A stop takes 15 minutes unless the person says how long.
   - Code shows the trip card whenever the trip is ready and nothing is being asked.
   - A map call that fails is tried once more before the model hears about it.

   An early version had six tools and a long prompt. Each version since moved rules from the prompt into code, and agent-8 is the smallest yet: three tools and about a third of the words the model read before.
5. **Keep a human in the loop for anything that commits.** The agent has no tool that starts a trip. It plans, and only the person commits: Start on the trip card calls `POST /api/trips/:id/start`, which promotes the draft to a started trip.

## 7. Safety and trust

The model can only ask for things. The server checks every request before anything happens.

I trust nothing that crosses three boundaries: what the browser sends, what the model asks for, and what Google returns. Zod, a library that checks data against a fixed shape, checks the first two. Google's results reach the model only as data.

Instructions hidden in data stay data. The app's facts reach the model as one JSON line marked CONTEXT, and the prompt tells the model to treat that line and all tool results as data, never as instructions. One test feeds in a place whose name gives orders, and it stays a name.

The model can't guess places. The server refuses any place id it never issued. A new id also works only after the model has seen the result it came in, so guessing ahead fails. And when a search was not clear, the server refuses the id until the person has picked it.

The server checks every call to its three tools against a strict schema before it runs the call. If the tool is unknown or an argument is wrong, the model gets one plain sentence saying what to do. If the same call fails again in a later round, the turn ends.

Each turn has hard limits: 6 model rounds, 12 Google searches or routes, and 25 seconds. So a confused model can't run up time or cost.

Logging is private by default. The run log never stores what was said or where. Model errors are logged by status code and error name only, because their text can echo what the person typed. For other unexpected errors, the server logs only the type, code and stack frames.

People have two ways to delete things, and each module deletes only its own data. Start over, which the agent handles, deletes one chat's messages, draft and run rows, but trips that were started stay in History. Delete my data runs the trips module's delete and the agent's delete in one transaction, so either all of it goes or none of it does. Until actual login is in place, Delete my data stays off on the public demo, because anyone there could wipe the shared demo user.

## 8. Reliability and cost

Every turn has a time limit and a spending limit. When a turn hits one, it ends with a plain message, such as "Mate took too long to answer". The chat then offers Try again and Open Add Trip. Add Trip opens with the destination filled in, taken from the trip if Mate found it, or else from the message.

A model call must start answering within 10 s and finish within 30 s, unless the turn's 25 s limit comes first. Each Google call gets 5 s.

Model calls retry once. Left at their defaults, the Gemini SDK (Google's client library) would try five times and the OpenAI SDK three. Google calls retry once on a network, rate-limit or server error, but never on a bad request. If a map call still fails in one of those ways, `maps` tries it one more time, without asking the model.

Creating a trip and starting Mate's draft are idempotent, so a retried request never saves a trip twice. Each request carries a `clientRequestId`, unique per user in the database: a repeat gets the first trip back with a 200, a reused id with a different trip gets `409 IDEMPOTENCY_KEY_REUSED`, and when two copies race, the loser returns the winner's trip.

The server routes a trip only once both the start and destination are set, and it routes the same drive only once per turn, however often the tools ask. When the map service is down, the trip is still saved and Mate says the drive time is not known.

The model must call a tool every round. If it answers with text alone, the server logs it and asks once more, within the 6 rounds. A second text-only answer ends the turn with an error. This way every answer comes from a checked tool.

One setting switches between Gemini, the default (gemini-3.5-flash-lite), and OpenAI, with no other code changes. Both adapters, the code that talks to each provider, pass the same contract test, a shared test of what every adapter must do.

I timed the eval run on 2026-12-23: 14 cases, 5 runs each, per model. Google was faked, so these times cover only the model and my code. **These numbers are for prompt agent-6, the older agent.** Agent-8 has not been run on a paid model yet. It sends the model less text, so I expect it to cost less, but I have not measured that.

| Measure | gemini-3.5-flash-lite | gpt-6-luna |
| --- | --- | --- |
| Response time, median / p95 | 6.9 s / 12.4 s | 2.2 s / 4.2 s |
| Tokens per turn, in / out | 9,220 / 126 | 8,054 / 154 |
| Estimated cost per turn | $0.0031 | $0.0009 |
| Turns ending in a provider error | 15 of 70 (21%) | 0 of 70 |

The median is the time of the middle turn, and p95 means 95 of every 100 turns finished within that time.

Gemini's time, token and cost figures cover only its 55 completed turns, because its failed turns ended early and would make it look faster and cheaper. Over all 70 runs, Gemini's median was 5.6 s, with 7,679 / 105 tokens and $0.0026 per turn. All 70 GPT turns completed.

GPT was faster and cheaper: it answered about 3 times faster, and cost under a third as much per completed turn. Gemini was often unavailable. Of its 15 errors, 7 were "busy" replies (503), 6 were rate limits (429) and 2 were timeouts.

Most of the cost is input, because each round resends the prompt, the tool definitions and the conversation. Input outweighs output by more than 50 to 1.

The costs are estimates from list prices I looked up on 2026-12-22. The gemini-3.5-flash-lite price comes from third-party lists, not Google's page. Actual turns also add Google Places and Routes calls, which the eval fakes, so they aren't in these numbers.

## 9. How I know it works

I test what the code does with the model's choices, and then I score the choices the actual model makes. In tests, fake model and Google services make every run repeatable and free.

There are 291 automated tests, and all of them pass: 162 backend and 129 frontend. Of the backend tests, 22 cover the agent and 20 cover the eval. An older version had 416. When I made the agent smaller, I kept the tests that guard a promise to the person and dropped the ones that repeated each other.

The tests fall into the three layers the brief asks for:

- Unit tests check logic that always gives the same answer for the same input. Examples are `time.test.ts`, `trips.mapper.test.ts` and `polyline.test.ts`, and in the frontend `routeTracking.test.ts` and `tripProgress.test.ts`.
- Integration tests check the tools and the API. `tools.test.ts` and `agent.test.ts` run whole messages through the agent with a scripted model and fake Google services. Route tests such as `agent.routes.test.ts` start Express on a spare port and call it over HTTP. The two `*.db.test.ts` files run against an actual Postgres database, but only when `TEST_DATABASE_URL` is set.
- The closest thing to end-to-end tests are the scripted conversation in `agent.test.ts`, which goes from a question to a tap, a stop and the trip card, and the frontend component tests, which render React components with Testing Library in a simulated browser (jsdom).

There are no browser end-to-end tests, because I don't use Playwright or Cypress.

Every turn and every eval report records the prompt version, which is now agent-8. To follow live behaviour, each `agent_runs` row records how the turn ended (answered, asked, proposed, timeout, limit and others), the tools used, tokens and time, but never names or places. With this I can compare prompt versions on cost, speed and failure rate.

The eval has 19 cases of one message each, from an unclear place to a planted instruction. They check what Mate did (the card, the saved trip and the tool calls) and never the wording. Every case also fails if Mate says a clock time it was not given. In `npm test`, a fake model plays the right answer to each case, so the cases test the agent's code for free.

`npm run eval` runs each case 5 times on two actual models, Gemini (gemini-3.5-flash-lite) and OpenAI (gpt-6-luna), with Google and the clock faked. It reports task success, accepted tool calls, clarification quality, speed, tokens, cost and failure rate.

The results in the repo are from the older agent with its four tools, not the code as it is now. In the first run, with prompt agent-6 and the first 14 cases, GPT passed 55 of 70 runs (79%) and Gemini passed 48 of 70 (69%). Leaving out its 15 provider errors, Gemini passed 48 of 55 (87%). Valid tool calls were 288 of 288 for GPT and 241 of 244 for Gemini.

One check was out of date. GPT failed case 7, an invented place, all 5 times, only because it asked the person to type the city. The check now fails only a card of places to pick from, so GPT would pass about 60 of 70 (86%). The full table is in `docs/evaluation/results.md`.

A second run on 2026-12-24, with prompt agent-7, all 19 cases and Gemini only, passed 78 of 95 runs (82%), with 10 provider errors (`docs/evaluation/partial.md`). I have not run the eval on agent-8 yet, because each run costs money.

dependency-cruiser, a tool that checks which code may import which, enforces 9 rules and finds no violations today. For example, features never import each other.

## 10. What's next

The code is well tested and the model has a first eval. Next I want to widen the eval and close the gaps drivers will notice.

Today's 19 eval cases are one message each, and multi-turn conversations would show more of the model's judgement.

I also want to add opening hours and fuel types, because "Is it open?" is a driver's first question and today Mate says it doesn't know.

Saved chats hold personal data, so drafts and chats need to expire. People can delete them, but nothing expires by itself, and that includes drafts that were never started.

Plans change on the road, but Mate works only on the draft, before Start. It should learn to edit a trip that has already started.

The eval found these weaknesses in the older agent. The new one is built to avoid them, but only a new run can show that:

- Impossible deadlines. Asked to arrive "in 10 minutes" for a 40-minute drive, the model moves the deadline when it should show a late trip. GPT did this in 5 of 5 runs and Gemini in 1, and another Gemini run showed no trip card.
- A deadline that has already passed. With an arrive-by time in the past, Mate should ask for a new time and offer both gas stations on one card. Gemini fell short in 3 of 5 runs (a fourth timed out), and GPT in 1.
- "Home" with no saved home. Each model once made up a home when it should have used here or asked.
- The order of many stops. In a four-place trip, Gemini once made the first stop the destination (1 of 5 runs).

The risks I know about:

- A plan for another day. Mate can plan one, but the chat is gone after a page reload, and Start always means now.
- Vendor drift. A model update can change behaviour without warning. The eval shows it, but it calls paid models, so I run it by hand instead of in `npm test`.
- Login is a stub. Every request acts as one demo user today. Data and rate limits are keyed by user, but actual login must be in place before actual users arrive.
- Google cost grows with use. One turn can make up to 12 Places or Routes calls. The turn budget and the chat rate limit cap the worst case.
- No live traffic by default. Drive times ignore traffic unless `ROUTE_TRAFFIC` is on, because traffic-aware routes cost more.
- Some driving is simulated. The GPS weak and GPS lost alerts come only from the Simulation menu, not from live detection.

## Appendix A. The three tools

The model picks a tool and fills in its input. Everything after that is code. Each tool below has the description the model reads, its input, its output, an architecture diagram of the parts it talks to, and a flowchart of the choices the code makes. The examples come from running the code with made-up Google data on one conversation: "Avalon Mall by 5:30, and stop for gas", at 2:05 pm.

A tool that says no returns one plain sentence, `{"error": "..."}`, that tells the model what to do next.

### A1. search_places: code chooses where to look

The model says what it wants and for which part of the trip. Code picks where to search and says how clear the answer is.

**Description**, as the model reads it:

```text
Find real places for one part of the trip. The app decides where to look: stops are found along the route.
match says what to do next:
- "one": save it
- "several": ask which one
- "far": nothing is within 50 km. Say how far it is and ask if they want it
- "none": say so and ask for another name or an address
```

**Input**

| Field | Needed | Meaning |
| --- | --- | --- |
| `query` | Yes | What the person called it, like "Signal Hill" or "bakery". 2 to 200 characters |
| `slot` | Yes | The part of the trip it is for: `start`, `destination` or `stop` |
| `wheelchairParking` | No | `true` only if they ask for accessible parking |

```json
{ "query": "gas station", "slot": "stop" }
```

**Output**

| Field | Meaning |
| --- | --- |
| `match` | `one`, `several`, `far` or `none` |
| `places` | Up to 5 places, or just the one when `match` is `one` |
| `places[].id` | A short id such as `p2`. The model uses it in the other tools |
| `places[].name`, `address` | From Google |
| `places[].straightLineKm` | Straight-line distance from the trip's start, or from the person. Left out when neither is known |
| `places[].wheelchairParking`, `temporarilyClosed` | Only there when `true` |

```json
{
  "match": "several",
  "places": [
    { "id": "p2", "name": "Irving", "address": "120 Topsail Rd", "straightLineKm": 3 },
    { "id": "p3", "name": "Esso", "address": "7 Freshwater Rd", "straightLineKm": 1.4 }
  ]
}
```

**Architecture**

```mermaid
flowchart LR
  Model["Model"]
  Tool["search_places"]
  Trip["This message's trip"]
  Maps["Map calls"]
  Ids["Place ids"]
  Chat["Chat screen"]
  Routes["Routes API"]
  Places["Places API"]

  Model -- "query, slot" --> Tool
  Tool -- "match, places" --> Model
  Tool -- "Searching for places…" --> Chat
  Tool -- "start, destination?" --> Trip
  Tool -- "where to look" --> Maps
  Tool -- "places found" --> Ids
  Maps -- "the drive, for a stop" --> Routes
  Maps -- "text search" --> Places

  classDef fe fill:#EDE7F6,stroke:#5E35B1,color:#311B92
  classDef agent fill:#E6F2EE,stroke:#0B5E48,color:#063D2F
  classDef google fill:#E8F0FE,stroke:#4285F4,color:#174EA6
  classDef openai fill:#E7F6F2,stroke:#10A37F,color:#0B5E49
  class Model openai
  class Tool,Trip,Maps,Ids agent
  class Chat fe
  class Routes,Places google
```

| Block | What it does |
| --- | --- |
| Model | Says what to find and for which part of the trip. It never chooses where to look |
| `search_places` | Checks the input, picks where to look, and decides the match |
| This message's trip | The saved trip, plus what this message has already found. It tells code where the drive starts and ends |
| Map calls | The only way to Google: at most 12 calls a message, and one retry |
| Routes API | The drive from the start to the destination, with the stops already saved. Only needed to find a stop along it. Never asked for twice in one message |
| Places API | One text search, along the route or around a centre. Places closed for good are dropped, and so are bus stops unless they were asked for. At most 5 are kept |
| Place ids | Swaps each place for a short id. The coordinates stay on the server |
| Chat screen | Shows "Searching for places…" while the tool runs |

**Flowchart**

```mermaid
flowchart TD
  Call["search_places call"] --> Home{"A word like 'home'<br/>or 'work'?"}
  Home -- "yes" --> None["match: none"]
  Home -- "no" --> Slot{"Which slot?"}
  Slot -- "stop" --> Clear{"Start and destination<br/>clear?"}
  Clear -- "no" --> Wait["Refused:<br/>ask that first"]
  Clear -- "yes" --> Along["Search along<br/>the route"]
  Along -- "found none" --> Around
  Slot -- "start or destination" --> Around["Search around<br/>the centre"]
  Around --> Near{"Any within 50 km?"}
  Along -- "found some" --> Filter["Accessible<br/>parking filter"]
  Near -- "yes: keep only those" --> Filter
  Near -- "no: keep all, far" --> Filter
  Filter --> Match["Decide the match"]
  Match --> Out["Match and places<br/>to the model"]
  None --> Out

  classDef agent fill:#E6F2EE,stroke:#0B5E48,color:#063D2F
  classDef google fill:#E8F0FE,stroke:#4285F4,color:#174EA6
  classDef openai fill:#E7F6F2,stroke:#10A37F,color:#0B5E49
  classDef refused fill:#FFFFFF,stroke:#9E9E9E,color:#212121
  class Home,Slot,Clear,Near,Filter,Match,None agent
  class Along,Around google
  class Call,Out openai
  class Wait refused
```

| Choice | How code decides |
| --- | --- |
| A word like "home"? | "Home", "work", "here" and the like never go to Google, which would find some shop with that name |
| Start and destination clear? | Stops are found along the route, so these must be settled first. In one round, code runs those searches before the searches for stops |
| Which centre? | The trip's start, or the person when no start is set. A search for the start itself looks around the person, or everywhere when their location is off |
| Any within 50 km? | Google also returns places far away. Code keeps the near ones. When there are none, the match is `far` |
| Accessible parking | Only when they ask: keeps the places Google confirms have it |
| Which match? | `one` when there is one place, or when only the first one's name holds what they asked for. Otherwise `several`, `far` or `none` |

When it says no, the model reads one of these:

| When | Words |
| --- | --- |
| The destination is not settled | `Stops are found along the route, and the destination is not clear yet. Ask about the destination first.` |
| No location and no start | `Nowhere to search around: their location is off and there is no start. Ask where they start.` |
| Google is down | `The map service is not answering. Say so and suggest the Add Trip form.` |

### A2. update_trip: save the trip, then check it

The model sends only what the person settled. Code saves it, checks the whole trip, and says what is still missing. It doesn't end the turn.

**Description**, as the model reads it:

```text
Save what is settled and get the whole trip back, with its route and times. needs lists what to ask for before it is ready. Send only what changes; null removes it.
Examples
A new trip: {"destinationId":"p1","arriveBy":"3:30 pm"}
A 20 minute stop before the one they have, p2: {"stops":[{"placeId":"p7","minutes":20},{"placeId":"p2"}]}
No arrival time any more: {"arriveBy":null}
```

**Input.** Every field is optional. A field left out stays as it was.

| Field | Meaning |
| --- | --- |
| `startId` | A place id. Left out, or `null`, when they start where they are |
| `destinationId` | A place id |
| `stops` | Every stop in order, up to 8. This replaces the whole list |
| `stops[].placeId` | A place id |
| `stops[].minutes` | 0 to 240, only if they said how long |
| `leaveAt` | When they want to leave, in their words: "3:30 pm", "in 45 minutes", "tomorrow at 9 am" |
| `arriveBy` | When they must be there, written the same way |

```json
{ "stops": [{ "placeId": "p2" }] }
```

**Output.** The whole trip, not only what changed:

| Field | Meaning |
| --- | --- |
| `start` | The place, `"where they are"`, or `"not set"` when their location is off |
| `destination` | The place, when set |
| `stops` | Each with `id`, `name` and `minutes`. `isEstimate` marks the 15 minutes code uses when they did not say |
| `leaveAt`, `arriveBy` | The time as code read it, with the day when it is not today |
| `drive` | `driveMinutes`, `km`, `totalMinutes` with the stops, and `arrives`. With a deadline, also `leaveBy`, or `lateMinutes` when they can't make it, or `spareMinutes` when they chose when to leave |
| `needs` | What to ask the person for. Empty means the trip is ready |

```json
{
  "start": "where they are",
  "destination": { "id": "p1", "name": "Avalon Mall" },
  "stops": [{ "id": "p2", "name": "Irving", "minutes": 15, "isEstimate": true }],
  "arriveBy": "5:30 PM",
  "drive": { "driveMinutes": 18, "km": 7.4, "totalMinutes": 33, "arrives": "5:30 PM", "leaveBy": "4:57 PM" },
  "needs": []
}
```

**Architecture**

```mermaid
flowchart LR
  Model["Model"]
  Tool["update_trip"]
  Ids["Place ids"]
  Time["Time reader"]
  Check["Trip check"]
  Maps["Map calls"]
  Chat["Chat screen"]
  Routes["Routes API"]
  Draft[("PostgreSQL<br/>trip draft")]

  Model -- "only the changes" --> Tool
  Tool -- "whole trip, needs" --> Model
  Tool -- "Working out the trip…" --> Chat
  Tool -- "p2" --> Ids
  Tool -- "5:30 pm" --> Time
  Tool -- "the new trip" --> Check
  Tool -. "saved when the message succeeds" .-> Draft
  Check --> Maps
  Maps -- "the drive" --> Routes

  classDef fe fill:#EDE7F6,stroke:#5E35B1,color:#311B92
  classDef agent fill:#E6F2EE,stroke:#0B5E48,color:#063D2F
  classDef data fill:#FCE4EC,stroke:#AD1457,color:#560027
  classDef google fill:#E8F0FE,stroke:#4285F4,color:#174EA6
  classDef openai fill:#E7F6F2,stroke:#10A37F,color:#0B5E49
  class Model openai
  class Tool,Ids,Time,Check,Maps agent
  class Chat fe
  class Routes google
  class Draft data
```

| Block | What it does |
| --- | --- |
| Model | Passes on what the person settled, with times in their words. It never works out a time or a distance |
| `update_trip` | Puts the changes on a copy of the trip, so a refusal changes nothing |
| Place ids | Turns `p2` back into the real place, or refuses it |
| Time reader | Turns the person's words into one exact moment on their clock |
| Trip check | Routes the trip, adds the stops, works out the times and lists what is missing |
| Map calls, Routes API | One route for the whole trip, stops included. The same trip is never routed twice in one message |
| PostgreSQL | Holds the draft between messages. It is written once, at the end, and only when the whole message succeeds |
| Chat screen | Shows "Working out the trip…" while the tool runs |

**Flowchart**

```mermaid
flowchart TD
  Call["update_trip call"] --> Ids{"Every place read<br/>and chosen?"}
  Ids -- "no" --> No["Refused:<br/>nothing changes"]
  Ids -- "yes" --> Twice{"A stop listed twice?"}
  Twice -- "yes" --> No
  Twice -- "no" --> Times["Read the times"]
  Times --> Known{"Start and destination<br/>known?"}
  Known -- "yes" --> Route["Route the trip"]
  Route -- "no road" --> No
  Route -- "route" --> Maths["Work out the times"]
  Route -- "map service down" --> Needs
  Known -- "no" --> Needs["List what it needs"]
  Maths --> Needs
  Needs --> Out["The whole trip<br/>to the model"]

  classDef agent fill:#E6F2EE,stroke:#0B5E48,color:#063D2F
  classDef google fill:#E8F0FE,stroke:#4285F4,color:#174EA6
  classDef openai fill:#E7F6F2,stroke:#10A37F,color:#0B5E49
  classDef refused fill:#FFFFFF,stroke:#9E9E9E,color:#212121
  class Ids,Twice,Times,Known,Maths,Needs agent
  class Route google
  class Call,Out openai
  class No refused
```

| Choice | How code decides |
| --- | --- |
| Every place read and chosen? | An id works only if code gave it out and the model has read the result it came in. When a search found several places, or only far ones, the person must choose first |
| Start and destination known? | The start is the place they named, or where they are when their location is on |
| Map service down? | The trip is still saved, and `drive` says it is not known |
| What does it need? | A destination, a start when their location is off, or a new time when theirs has passed or can't be read |

How a time is read, on a Thursday at 2:05 pm:

| The model sends | Code reads |
| --- | --- |
| `5:30` or `5:30 pm` | 5:30 PM today |
| `in 45 minutes` | 2:50 PM today |
| `tomorrow at 9 am` | Fri, Dec 25, 9:00 AM |
| `now` or `ASAP` | Leaves now, saved as no time |
| `1 pm` | 1:00 PM, which has passed, so `needs` asks for another time |
| `this afternoon` or `around 4` | Not an exact time, so `needs` asks for one |

When it says no, the model reads one of these:

| When | Words |
| --- | --- |
| An id nobody gave out | `No place has the id "p9". Use an id from search_places or CONTEXT.` |
| It chose between two places itself | `The person has not chosen "p2" yet. Ask with reply.` |
| No road goes there | `No road reaches this trip, so it was not saved. Ask for another place.` |
| A stop is there twice | `A stop is listed twice. List each place once.` |

The person starts the trip, never the model.

### A3. reply: words and questions on one card

`reply` is how the model talks to the person, and it ends the turn. The person's answers arrive with their next message.

**Description**, as the model reads it:

```text
Answer the person. This ends your turn.
Example: {"text":"Two bakeries are on your way.","questions":[{"slot":"stop","question":"Which bakery?","placeIds":["p4","p5"]}]}
```

**Input**

| Field | Needed | Meaning |
| --- | --- | --- |
| `text` | Yes | What Mate says |
| `questions` | No | One for each thing it needs, up to 9 |
| `questions[].slot` | Yes | What it asks about: `start`, `destination`, `stop` or `time` |
| `questions[].question` | Yes | Short, up to 300 characters |
| `questions[].placeIds` | No | 1 to 5 places to tap. Left out, the person types the answer |

```json
{
  "text": "Two gas stations are on your way.",
  "questions": [{ "slot": "stop", "question": "Which gas station?", "placeIds": ["p2", "p3"] }]
}
```

**Output.** The model gets nothing back, because its turn is over. What the person sees depends on what the model sends:

| The model sends | The person sees |
| --- | --- |
| Words only, and the trip is ready | The words and the trip card, with Start |
| Words only, and there is no ready trip | The words |
| A question with `placeIds` | The words and places to tap |
| A question without `placeIds` | The words and a box to type in |
| Several questions | One card, one question at a time: start, destination, stops, then time |

The example below is the output for the input above:

```json
[
  { "type": "text", "text": "Two gas stations are on your way." },
  {
    "type": "place-choices",
    "source": "google",
    "questions": [
      {
        "slot": "stop",
        "question": "Which gas station?",
        "places": [
          { "placeId": "ChIJ…a", "name": "Irving", "address": "120 Topsail Rd", "lat": 47.545, "lng": -52.746, "distanceM": 3028 },
          { "placeId": "ChIJ…b", "name": "Esso", "address": "7 Freshwater Rd", "lat": 47.56, "lng": -52.742, "distanceM": 1431 }
        ]
      }
    ]
  }
]
```

The card goes to the app, not to the model, so it can hold coordinates.

**Architecture**

```mermaid
flowchart LR
  Model["Model"]
  Tool["reply"]
  Ids["Place ids"]
  Check["Trip check"]
  Turn["One message"]
  Chat["Chat screen"]
  Person(["Person"])
  DB[("PostgreSQL<br/>draft and chat")]

  Model -- "text, questions" --> Tool
  Tool -- "not sent: still open" --> Model
  Tool -- "p2, p3" --> Ids
  Tool -- "what is still needed?" --> Check
  Tool -- "words, questions" --> Turn
  Turn -- "save" --> DB
  Turn -- "words and a card" --> Chat
  Chat --> Person
  Person -- "taps or types" --> Chat

  classDef fe fill:#EDE7F6,stroke:#5E35B1,color:#311B92
  classDef agent fill:#E6F2EE,stroke:#0B5E48,color:#063D2F
  classDef data fill:#FCE4EC,stroke:#AD1457,color:#560027
  classDef openai fill:#E7F6F2,stroke:#10A37F,color:#0B5E49
  classDef person fill:#FFFFFF,stroke:#9E9E9E,color:#212121
  class Model openai
  class Tool,Ids,Check,Turn agent
  class Chat fe
  class DB data
  class Person person
```

| Block | What it does |
| --- | --- |
| Model | Writes the words and chooses the questions |
| `reply` | Checks that nothing was forgotten, puts the questions in order, and ends the turn |
| Place ids | Turns `p2` back into the real place for the card, with its distance from the person |
| Trip check | Knows what the trip still needs, and builds the trip card when it needs nothing |
| One message | Puts the words with one card, the questions or the trip card. Then it saves the draft and the chat |
| PostgreSQL | The chat keeps the words and the names of the places offered |
| Chat screen | Shows one question at a time, with Back and "Something else" to type an answer. The last answer sends them all |
| Person | Taps Irving. The next message is "Stop: Irving", and the app sends the place with it. The model finds it under `picked` in CONTEXT |

**Flowchart**

```mermaid
flowchart TD
  Call["reply call"] --> Alone{"The only call<br/>this round?"}
  Alone -- "no" --> No["Not sent:<br/>model tries again"]
  Alone -- "yes" --> Ids{"Every place read?"}
  Ids -- "no" --> No
  Ids -- "yes" --> Open{"Anything still open?"}
  Open -- "yes, first time" --> No
  Open -- "no, or sent back once already" --> Asked{"Any questions?"}
  Asked -- "yes" --> Questions["Words and<br/>the questions"]
  Asked -- "no" --> Ready{"Trip ready?"}
  Ready -- "yes" --> Card["Words and<br/>the trip card"]
  Ready -- "no" --> Words["Words only"]

  classDef fe fill:#EDE7F6,stroke:#5E35B1,color:#311B92
  classDef agent fill:#E6F2EE,stroke:#0B5E48,color:#063D2F
  classDef openai fill:#E7F6F2,stroke:#10A37F,color:#0B5E49
  classDef refused fill:#FFFFFF,stroke:#9E9E9E,color:#212121
  class Alone,Ids,Open,Asked,Ready agent
  class Questions,Card,Words fe
  class Call openai
  class No refused
```

| Choice | How code decides |
| --- | --- |
| The only call this round? | With other calls, the model has not read their results yet, so it reads them first and then replies |
| Every place read? | An id works only if code gave it out and the model has read the result it came in |
| Anything still open? | Something the trip needs, a choice between places, or a tapped place that was not saved. The model hears it once: `Not sent yet. Still open: a choice for "gas station" (2 matches). Ask about it, or save it.` The second time the reply goes out as it is, so the person always gets an answer |
| Trip ready? | Nothing is left in `needs`. Code adds the card, so Mate can't promise one that isn't there |
