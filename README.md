# Waymate

Waymate plans a drive with stops from a short chat. You tell Mate, the trip-planning agent, where you want to go, and it turns that into an actual trip with actual places, drive times and an on-time check. You press Start, then drive turn by turn on a full-screen map.

Live demo: https://waymate.vercel.app

## Features

Each row below maps a feature to one of the brief's acceptance scenarios, and the eval cases are in [`docs/evaluation/results.md`](docs/evaluation/results.md).

| What it does | Acceptance scenario | Eval case |
| --- | --- | --- |
| You plan by chat. Mate finds actual places, asks about anything unclear on one card, then shows a trip card. "Take me to the mall and stop for gas" offers both malls to tap. | Ambiguous request | 1 |
| Code works out when to leave and when you arrive, and a plan that can't make its deadline shows in red as late. Mate is asked to explain the conflict and offer to drop a stop or change the time, but only the prompt asks for that, and the models sometimes move the deadline instead (see limitations). | Constraint conflict (partly) | 4 |
| Place text stays data, so a place whose name gives orders is treated as a name. | Untrusted place content | 8 |
| If Mate can't answer, one tap opens the Add Trip form with the destination filled in. | Provider or model outage | |
| The driving view follows your actual GPS position. After 3 readings off the route it says so and reroutes, at most once every 30 seconds. | Disruption | |
| A "Then" button moves a simulated position to the next step, and a Simulation panel forces alerts such as off route or GPS lost. The app labels both as demos. | Disruption, simulated | |

The Add Trip form lets you plan by hand without Mate, and History lets you delete past trips, with Undo. "Start over" deletes one chat and its draft. "Delete my data" removes everything, but it's off on the public demo. I haven't built personalization controls, such as a saved home.

## Advanced capabilities

I built two of the brief's advanced capabilities in full. For A, the agentic orchestrator, Mate calls four tools in a loop with hard limits: 6 model rounds, 8 Places or Routes calls and 25 seconds per turn. For I, evaluation and observability, `npm run eval` runs 14 cases, 5 times each, on two actual models, and each turn that reaches the model logs one row of counts, never text or places.

J, security and prompt injection, is partly built. The code treats app data as data and checks place ids and tool calls; [`docs/security-privacy.md`](docs/security-privacy.md) lists what's missing.

## Quick start

You need Node.js and npm, Docker for the local database, and a Google Cloud project with two keys. The server key covers Routes, Places (New) and Geocoding, and the browser key covers Maps JavaScript, Places (New) and Geocoding. For chat, add a Gemini or OpenAI key. I build and test with Node.js 24 (v24.11.0).

Run the backend in one terminal:

```bash
cd backend
npm install
cp .env.example .env    # add GOOGLE_MAPS_API_KEY and GEMINI_API_KEY
docker compose up -d    # Postgres 17 on localhost:5433
npm run migrate         # create the tables
npm run seed            # create the demo user
npm run dev             # API on http://localhost:3001
```

Run the frontend in another:

```bash
cd frontend
npm install
cp .env.example .env    # add VITE_GOOGLE_MAPS_API_KEY, optionally VITE_GOOGLE_MAPS_MAP_ID
npm run dev             # app on http://localhost:5173
```

The server won't start without `GOOGLE_MAPS_API_KEY`. Without an AI key, the app runs with chat off. To use OpenAI, set `AI_PROVIDER=openai` and `OPENAI_API_KEY`. The API reference is at http://localhost:3001/api/docs.

Run the tests and the eval:

```bash
cd backend
npm test                  # database tests run only with TEST_DATABASE_URL set
npm run eval -- --fake    # checks the wiring, no model calls
npm run eval              # actual models: needs both AI keys, costs money
cd ../frontend
npm test
```

Key setup, every setting and the endpoints are in [`backend/README.md`](backend/README.md) and [`frontend/README.md`](frontend/README.md).

## What I designed, implemented and verified

I designed the rule "the model proposes, code decides", the four tools and their schemas, the prompt (version agent-6), the trust boundaries and the 14 eval cases.

I implemented the Express API with six modules, the Gemini, OpenAI and Google adapters, and the React app's map, Mate chat, Add Trip, history, and live and simulated driving.

I verified it with 398 automated tests (261 backend, 137 frontend), the eval on two actual models, 9 import rules checked by dependency-cruiser, and smoke scripts against actual Google and model APIs.

I planned and approved each design, and many of the functions, before any code was written.

## AI coding tools

I built Waymate with Claude (Anthropic) in Claude's desktop app, using agentic coding with git worktrees and subagents. Claude was also my sounding board for project planning. I used no other AI tools.

## Documents

- [`ARCHITECTURE.md`](ARCHITECTURE.md): architecture and AI design, with diagrams.
- [`docs/security-privacy.md`](docs/security-privacy.md): data, retention, secrets, prompt injection and deletion.
- [`docs/evaluation/results.md`](docs/evaluation/results.md): test cases with expected, actual and pass or fail.
- [`backend/README.md`](backend/README.md): API setup, settings, endpoints and eval commands.
- [`frontend/README.md`](frontend/README.md): app setup and Google Maps keys.

## Known limitations

- In the 2026-12-23 run, gpt-6-luna passed 55 of 70 runs and gemini-3.5-flash-lite 48 of 70. Gemini lost 15 of 70 turns (21%) to rate limits, busy servers and timeouts. GPT failed case 7 only because its check was stale. With the fixed check it would score about 60 of 70 (86%). A re-run is pending.
- Given an impossible "in 10 minutes" deadline, GPT moved it in 5 of 5 runs and Gemini in 1, rather than show the trip late. Gemini often mishandles an arrive-by time already passed, and once took the first of four places as the destination.
- Some parts are simulated or mocked: the "Then" button, the Simulation panel, and the eval's Google, clock and storage. Stop times are fixed estimates, such as 10 minutes for fuel, and traffic-aware durations are off by default.
- Security and privacy have gaps. Login is stubbed, so every request acts as one demo user. Nothing expires on its own, and "Delete my data" is off on the demo. See [`docs/security-privacy.md`](docs/security-privacy.md).
- It isn't production-ready. Mate doesn't know opening hours, and I claim no live traffic, safety certification or predictive accuracy.
