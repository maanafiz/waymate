# Waymate

Waymate is a navigation app you plan by chatting. You tell Mate, the trip planner, where you want to go. Mate finds the places, works out the drive times and tells you whether you will arrive on time. When the plan looks right, you press Start and drive with directions on a map.

Live demo: https://waymate-kappa.vercel.app

## How to run it

You need Node.js 24, Docker, and a Google Cloud project with two keys:

- a server key for Routes and Places (New)
- a browser key for Maps JavaScript, Places (New) and Geocoding

The steps to create them are here: [server key](backend/README.md#routes-come-from-google) and [browser key](frontend/README.md#google-maps-setup).

Chat also needs a Gemini or OpenAI key. Without one the app still runs, but chat is off.

Get the code:

```bash
git clone https://github.com/maanafiz/waymate.git
cd waymate
```

Start the backend:

```bash
cd backend
npm install
cp .env.example .env    # add GOOGLE_MAPS_API_KEY and GEMINI_API_KEY
docker compose up -d    # PostgreSQL
npm run migrate         # create the tables
npm run seed            # create the demo user
npm run dev             # http://localhost:3001
```

Start the frontend in a second terminal, from the `waymate` folder:

```bash
cd frontend
npm install
cp .env.example .env    # add VITE_GOOGLE_MAPS_API_KEY
npm run dev             # http://localhost:5173
```

Open http://localhost:5173 and ask Mate for a trip, such as "Take me to the Avalon Mall and stop for gas".

To use OpenAI instead of Gemini, set `AI_PROVIDER=openai` and `OPENAI_API_KEY` in `backend/.env`. To run the tests, use `npm test` in either folder.

[`backend/README.md`](backend/README.md) and [`frontend/README.md`](frontend/README.md) cover the Google keys, settings, database tables and API endpoints.

## What I built

The core app:

- Plan a trip in plain words, with up to 8 stops. Mate asks when something is unclear.
- Real places from Google. The server refuses any place the AI makes up.
- A map with the route, distance, drive time and arrival time.
- Live GPS while you drive, and a new route when you leave the planned one.
- Trip history that you can view and delete.
- A normal address form, for when location is off or the AI fails.

The advanced capabilities:

- **A. Trip-planning agent.** The AI chooses the next step using two tools, one to search for places and one to update the trip. My code checks every step before it runs.
- **I. Evaluation and observability.** 19 test cases run against real AI models, and every AI turn is logged without saving what was said.
- **J. Prompt-injection resistance, in part.** Place names are treated as data, never as instructions. Nothing scans the text the AI reads or writes.

I did not build B to H. [`ARCHITECTURE.md`](ARCHITECTURE.md#the-capabilities-i-did-not-build) has a short design for each.

## Acceptance scenarios

| Scenario | What Waymate does | Status |
| --- | --- | --- |
| Ambiguous request | Shows the matching places and lets you pick | Done |
| Mid-trip change | Adds a stop and keeps your deadline, while you are still planning | Done |
| AI or provider outage | Opens the address form with your destination filled in | Done |
| Constraint conflict | Shows how late you would be, but can misread "in 10 minutes" | Partly |
| Untrusted place content | Ignores instructions hidden in a place name | Partly |
| Disruption | Finds a new route when you go off route, but knows no road closures | Partly |
| Personalization | | Not built |

## What I did, and what AI did

I was the architect. I made the design decisions, and I planned each function with Claude and approved or rejected the plan before it was built. Claude (Anthropic) is the only AI coding tool I used. It wrote the code, the tests and these documents.

Three decisions I'd like to point out:

- The AI chooses, and the code decides. Anything with one right answer, such as times and distances, is in code and not in the prompt.
- The agent has two tools. It started with six, and I kept cutting because their rules were getting too long to explain.
- The trip is saved in the database, not in the chat, so there is one place to look for it.

I checked the work by using the app myself, locally and on the live site, and by tracing failures in the run log. I also ran the evaluation on Gemini and GPT. The automated tests run before every merge.

## Test results

On the latest code, GPT-6 Luna passed 18 of 19 cases, with one run each. Gemini passed 63 of the 78 runs that got an answer (81%). After I fixed the four failing cases and ran only those again, the combined score was 70 of 73 (96%). Gemini has not run all the cases on the latest code.

The cases were written while building the agent, so none were held back as unseen, and Google Maps is simulated in them. The expected and actual results are in [`agent-9-gpt-latest.md`](docs/evaluation/agent-9-gpt-latest.md) for GPT and [`agent-9.md`](docs/evaluation/agent-9.md) for Gemini.

## Known limitations

- There is no real login. Everyone shares one demo user.
- Saved data does not expire, and "Delete my data" is turned off on the live demo.
- Drive times do not include live traffic by default, and Mate does not know opening hours.
- The "Then" button and the Simulation panel use a simulated position and alerts, for demos.
- This is not production-ready.

## More documents

- [`ARCHITECTURE.md`](ARCHITECTURE.md): how the app and the AI agent work, with diagrams
- [`docs/security-privacy.md`](docs/security-privacy.md): what data is kept, how secrets are handled, and how to delete data
