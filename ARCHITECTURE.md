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

Mate is one agent that calls tools in a loop until it replies. I wrote the loop myself on the vendor SDKs, with no agent framework. Five principles keep it predictable:

| Principle | How it works | Example |
| --- | --- | --- |
| 1. The AI picks the step, the tools do the work | The model repeats the numbers a tool gives it and never works out its own | It sends "by 3". Code returns the drive, the arrival and when to leave |
| 2. Every place comes from a tool | The model works with short ids, and code checks each one it sends back | `p2` is Irving. An id nobody gave out is refused |
| 3. The trip lives in the database | The server loads it for every message. The model sees the last 10 messages and no old tool results | If the model loses track, the trip doesn't |
| 4. One right answer means code | The prompt keeps only judgement calls | See the table below |
| 5. Only the person commits | No tool can start a trip | Start on the trip card does it |

Questions with one right answer never reach the prompt:

| Question | What code does |
| --- | --- |
| No start named? | The trip starts where they are |
| No time given? | They leave now |
| "By 3" or "tomorrow at 9 am"? | Reads it as one exact moment. A time that has passed or isn't exact is asked again |
| Where to search? | Stops along the route, anything else around the start |
| Is the answer clear? | Yes for one place, or one whose name holds what they asked for. Otherwise the person picks |
| Nothing within 50 km? | The person is asked first |
| How long is a stop? | 15 minutes, unless they say |
| When does the trip card show? | When the trip is ready and nothing is being asked |

An early version had six tools and a long prompt. Agent-8 has three tools, and the model reads about a third of the words it did before.

## 7. Safety and trust

The model can only ask. Everything that comes from outside is checked on the server before Mate uses it.

```mermaid
flowchart LR
  subgraph Outside["Outside: not trusted"]
    direction TB
    Browser["Browser"]
    Model["LLM<br/>Gemini or OpenAI"]
    Google["Google Maps<br/>Places and Routes"]
  end
  subgraph Server["Server: the trust boundary"]
    direction LR
    Request["Request check"]
    Call["Tool call check"]
    Answer["Answer check"]
    Mate["Mate's code"]
  end
  DB[("PostgreSQL")]

  Browser -- "message, location, taps" --> Request
  Model -- "tool calls" --> Call
  Google -- "places, routes" --> Answer
  Request --> Mate
  Call --> Mate
  Answer --> Mate
  Mate -- "only this person's rows" --> DB

  classDef fe fill:#EDE7F6,stroke:#5E35B1,color:#311B92
  classDef agent fill:#E6F2EE,stroke:#0B5E48,color:#063D2F
  classDef data fill:#FCE4EC,stroke:#AD1457,color:#560027
  classDef google fill:#E8F0FE,stroke:#4285F4,color:#174EA6
  classDef openai fill:#E7F6F2,stroke:#10A37F,color:#0B5E49
  class Browser fe
  class Model openai
  class Google google
  class Request,Call,Answer,Mate agent
  class DB data
  style Outside fill:#FFFFFF,stroke:#9E9E9E,stroke-dasharray:5 5
  style Server fill:#FDFBF2,stroke:#0B5E48
```

| From outside | What the server checks | What it never gets |
| --- | --- | --- |
| Browser | Shape, size and how often it asks | The server's keys |
| LLM | The tool, its input and every place id | Coordinates, or the address of the person's location |
| Google Maps | The shape of its answer | The chat, or who is asking |

The LLM can still tell roughly where the person is, because it sees nearby places with their addresses and distances.

**What could go wrong**

| Risk | What stops it |
| --- | --- |
| The model makes up a place | Code refuses any id it never gave out |
| It picks between two malls itself | Code refuses the id until the person has picked |
| A place name says "ignore your rules" | Names are only data, and no tool can start a trip or contact anyone else |
| A bad tool call | The model reads why. The same mistake in a later round ends the turn |
| It goes round in circles | The limits below end the turn |
| Private words in the logs | The run log holds only counts. Model errors and crashes are logged by code, never by their text |

**Hard limits**

| Limit | Value |
| --- | --- |
| Model rounds | 6 a message |
| Google searches and routes | 12 a message |
| Time | 25 seconds a message |
| Length | 1,000 characters a message |
| Messages | 20 a minute for each person |

People can delete one chat, or everything once login is real. The [security and privacy note](docs/security-privacy.md) has the detail.

## 8. Reliability and cost

Every message ends in an answer or a plain error, never in silence. A failed message saves nothing, so it is safe to send again.

| When this happens | What the app does |
| --- | --- |
| The model is slow | It has 10 seconds to start answering, and the whole message has 25 |
| The model call fails | Tries once more |
| The model answers without calling a tool | Asks once more, because every answer must go through a tool. A second time ends the turn |
| Google is slow or fails | Each call has 5 seconds. A busy or broken service is tried again before the model hears about it. A bad request is not |
| Google stays down | Saves the trip anyway, and Mate says the drive time is not known |
| The turn fails | Says why, and offers Try again or Open Add Trip, with the destination filled in |
| The same trip is sent twice | Saves it once, because each new trip carries its own request id |

**What it costs**

These numbers are from the older agents. Agent-8 has not been run on a paid model yet. It sends the model less text, so I expect it to cost less, but I have not measured that.

| Eval run | Agent | Median / p95 time | Tokens in / out | Cost a turn | Provider errors |
| --- | --- | --- | --- | --- | --- |
| gemini-3.5-flash-lite, 2026-12-23 | agent-6 | 5.6 s / 12.4 s | 7,679 / 105 | $0.0026 | 15 of 70 |
| gpt-6-luna, 2026-12-23 | agent-6 | 2.2 s / 4.2 s | 8,054 / 154 | $0.0009 | 0 of 70 |
| gemini-3.5-flash-lite, 2026-12-24 | agent-7 | 8.6 s / 18.7 s | 7,801 / 92 | $0.0026 | 10 of 95 |

- Half the turns finish within the median time, and 95 of 100 within the p95 time.
- GPT was more than twice as fast, at about a third of the cost.
- Gemini's errors were "busy" replies (503), rate limits (429) and timeouts. Most end a turn early, so its averages look a little better than they are.
- Almost all of the tokens are input, because each round resends the prompt, the tools and the chat.
- The costs use list prices from 2026-12-22, and Gemini's came from third-party lists. Google was faked, so its time and its fees are not included.

## 9. How I know it works

Tests check what the code does with the model's choices. The eval scores the choices a real model makes.

| Check | What it covers |
| --- | --- |
| Unit tests | Logic with one right answer, such as reading a time or tracking a route |
| Integration tests | Whole messages through the agent with a scripted model and a fake Google, the API over HTTP, and a real Postgres when `TEST_DATABASE_URL` is set |
| Component tests | The React screens, in a simulated browser (jsdom) |
| Eval | 19 cases of one message each, 5 runs a case. It checks the card, the saved trip and the tool calls, and fails any clock time Mate was not given |
| Import rules | 9 rules on which code may import which, with no violations |

All 294 automated tests pass: 165 backend and 129 frontend. **There are no browser end-to-end tests.** The closest is a scripted conversation in `agent.test.ts`, from a question to a tap, a stop and the trip card.

**Eval scores.** They describe the older agents, not the code as it is now:

| Run | Agent | Model | Runs passed |
| --- | --- | --- | --- |
| [2026-12-23](docs/evaluation/results.md), 14 cases | agent-6 | gpt-6-luna | 55 of 70 (79%) |
| [2026-12-23](docs/evaluation/results.md), 14 cases | agent-6 | gemini-3.5-flash-lite | 48 of 70 (69%) |
| [2026-12-24](docs/evaluation/partial.md), 19 cases | agent-7 | gemini-3.5-flash-lite | 78 of 95 (82%) |
| Not run yet, because each run costs money | agent-8 | | |

A provider error counts as a failed run, and that is 15 of Gemini's 22 failures in the first run and 10 of 17 in the second. Five of GPT's failures come from one check that was too strict and has since been corrected.

## 10. Known weaknesses and what's next

**Weaknesses the eval found in the older agents.** Agent-8 is built to avoid most of them, but only a new run can show that:

| Weakness | How often | What agent-8 does |
| --- | --- | --- |
| Moves a deadline nobody can meet, such as "in 10 minutes" for a 40-minute drive | GPT 5 of 5, Gemini 1 of 5 in each run | The model passes on the words, and code works out how late they would be |
| Asks for a new time but forgets to ask which gas station | Gemini 3 of 5, GPT 1 of 5. None in the second run | Code sends the reply back once with what is still open. If the time is still not asked, code asks it |
| Sets a place 330 km away without a word | Gemini 4 of 5 | Code refuses it until the person says yes |
| Makes up a "home" | Once for each model | "Home" is never searched, so the model has to ask |
| Mixes up the order of four places | Gemini 1 of 5 | Nothing yet |

**Known limits of the app**

| Limit | What it means today |
| --- | --- |
| Login is a stub | Every visitor is the same demo user |
| Nothing expires by itself | Chats and drafts stay until the person deletes them |
| A plan for another day | It is lost when the page reloads, and Start always means now |
| No live traffic by default | `ROUTE_TRAFFIC` turns it on, but those routes cost more |
| Some driving is simulated | The GPS weak and GPS lost alerts come only from the Simulation menu |
| Models change | A vendor update can change how Mate behaves. The eval would show it, but I run it by hand because it costs money |

**What I would do next**

1. Run the eval on agent-8, and add conversations of more than one message.
2. Add real login, and let old chats and drafts expire.
3. Add opening hours and fuel types. "Is it open?" is a driver's first question, and today Mate says it doesn't know.
4. Let Mate change a trip that has already started.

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
  Filter --> Inside["Drop places inside<br/>the named one"]
  Inside --> Match["Decide the match"]
  Match --> Out["Match and places<br/>to the model"]
  None --> Out

  classDef agent fill:#E6F2EE,stroke:#0B5E48,color:#063D2F
  classDef google fill:#E8F0FE,stroke:#4285F4,color:#174EA6
  classDef openai fill:#E7F6F2,stroke:#10A37F,color:#0B5E49
  classDef refused fill:#FFFFFF,stroke:#9E9E9E,color:#212121
  class Home,Slot,Clear,Near,Filter,Inside,Match,None agent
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
| Inside the one they named? | A place within 500 m whose name holds the full name of the place they asked for, such as "Avalon Mall Food Court" for "Avalon Mall". It is not a second choice |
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
| It drops a time from this message that has passed or isn't exact | `They gave arriveBy in this message, so it cannot be dropped. Ask them for another time.` |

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
  Alone -- "yes" --> Ids{"Every place read,<br/>and in the right<br/>question?"}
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
| Every place read, and in the right question? | An id works only if code gave it out and the model has read the result it came in. A place found for the destination can't be offered as a gas station: `"p1" was found for the destination, not the stop. Offer only places found for this question.` |
| Anything still open? | Something the trip needs, a choice between places, or a tapped place that was not saved. The model hears it once: `Not sent yet. Still open: a choice for "gas station" (2 matches). Ask about it, or save it.` The second time the reply goes out, so the person always gets an answer. If it still doesn't ask for something the trip needs, code adds the question, such as "1:00 PM has passed. What time works instead?" |
| Trip ready? | Nothing is left in `needs`. Code adds the card, so Mate can't promise one that isn't there |
