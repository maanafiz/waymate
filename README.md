# Waymate

Waymate plans a drive with stops from a short chat. You tell Mate, the trip-planning agent, where you want to go. It turns that into a real trip: real places, drive times and an on-time check. You press Start, then drive turn by turn on a full-screen map.

Live demo: https://waymate.vercel.app

## Features

Each feature names the brief's acceptance scenario it covers. The eval cases are in [`docs/evaluation/results.md`](docs/evaluation/results.md).

- **Plan by chat.** Mate finds real places, asks about anything unclear on one card, then shows a trip card. "Take me to the mall and stop for gas" offers both malls to tap. *Ambiguous request* (eval case 1).
- **On-time check.** Code works out when to leave and when you arrive. A plan that can't make its deadline still shows, marked late. *Constraint conflict* (case 4; see limitations).
- **Change the plan.** "Add a pharmacy after the gas station, keep my arrival" updates only what changed. *Mid-trip change* (case 5). This works before Start; Mate can't edit a started trip yet.
- **Place text stays data.** A place whose name gives orders is treated as a name. *Untrusted place content* (case 8).
- **Fallback when the model fails.** If Mate can't answer, one tap opens the Add Trip form with the destination filled in. *Provider or model outage.*
- **Live GPS driving.** The driving view follows your real position. After 3 readings off the route it says so and reroutes, at most once every 30 seconds. *Disruption.*
- **Simulated drive and alerts.** A "Then" button moves a simulated position to the next step. A Simulation panel forces alerts such as off route or GPS lost. The app labels both as demos. *Disruption, simulated.*
- **Add Trip form and history.** Plan by hand without Mate. Past trips can be deleted, with Undo.
- **Delete your data.** "Start over" deletes one chat and its draft. "Delete my data" removes everything, but is off on the public demo.
- **Not built:** personalization controls, such as a saved home.

## Advanced capabilities

- **Built: A, agentic orchestrator.** Mate calls four tools in a loop with hard limits: 6 model rounds, 8 Places or Routes calls and 25 seconds per turn.
- **Built: I, evaluation and observability.** `npm run eval` runs 14 cases, 5 times each, on two real models. Each turn that reaches the model logs one row of counts, never text or places.
- **Partly built: J, security and prompt injection.** Code treats app data as data and checks place ids and tool calls. [`docs/security-privacy.md`](docs/security-privacy.md) lists what is missing.

TODO(Mirza): list any other capability you describe but did not build.

## Quick start

You need Node.js and npm, Docker for the local database, and a Google Cloud project with two keys. The server key covers Routes, Places (New) and Geocoding; the browser key covers Maps JavaScript, Places (New) and Geocoding. For chat, add a Gemini or OpenAI key. TODO(Mirza): state the Node.js version you use.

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
npm run eval              # real models: needs both AI keys, costs money
cd ../frontend
npm test
```

Key setup, every setting and the endpoints are in [`backend/README.md`](backend/README.md) and [`frontend/README.md`](frontend/README.md).

## What Mirza designed, implemented and verified

- **Designed:** the rule "the model proposes, code decides", the four tools and their schemas, the prompt (version agent-6), the trust boundaries and the 14 eval cases.
- **Implemented:** the Express API with six modules, the Gemini, OpenAI and Google adapters, and the React app: map, Mate chat, Add Trip, history, live and simulated driving.
- **Verified:** 398 automated tests (261 backend, 137 frontend), the eval on two real models, 9 import rules checked by dependency-cruiser, and smoke scripts against real Google and model APIs.

Mirza planned and approved each function before any code was written. TODO(Mirza): confirm this wording.

## AI coding tools

Built with Claude (Anthropic) in Claude's desktop app, using agentic coding with git worktrees and subagents. TODO(Mirza): add any other AI tools you used.

## Documents

- [`ARCHITECTURE.md`](ARCHITECTURE.md): architecture and AI design, with diagrams.
- [`docs/security-privacy.md`](docs/security-privacy.md): data, retention, secrets, prompt injection and deletion.
- [`docs/evaluation/results.md`](docs/evaluation/results.md): test cases with expected, actual and pass or fail.
- [`backend/README.md`](backend/README.md): API setup, settings, endpoints and eval commands.
- [`frontend/README.md`](frontend/README.md): app setup and Google Maps keys.

## Known limitations

- **Eval results.** In the 2026-12-23 run, gpt-6-luna passed 55 of 70 runs and gemini-3.5-flash-lite 48 of 70. Gemini lost 15 of 70 turns (21%) to rate limits, busy servers and timeouts. GPT failed case 7 only because its check was stale. With the fixed check it would score about 60 of 70 (86%); a re-run is pending.
- **Model weaknesses.** Given an impossible "in 10 minutes" deadline, GPT moved it in 5 of 5 runs and Gemini in 1, rather than show the trip late. Gemini often mishandles an arrive-by time already passed, and once took the first of four places as the destination.
- **Simulated and mocked.** The "Then" button, the Simulation panel and the eval's Google, clock and storage are fake. Stop times are fixed estimates, such as 10 minutes for fuel. Traffic-aware durations are off by default.
- **Security and privacy gaps.** Login is stubbed, so every request acts as one demo user. Nothing expires on its own, and "Delete my data" is off on the demo. See [`docs/security-privacy.md`](docs/security-privacy.md).
- **Not production-ready.** Mate doesn't know opening hours. We claim no live traffic, safety certification or predictive accuracy.
