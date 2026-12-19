# Waymate frontend

React + TypeScript + Vite, styled with Tailwind CSS v4 and shadcn/ui.

## Setup

```bash
npm install
cp .env.example .env   # then fill in your keys
npm run dev
```

## Scripts

- `npm run dev` – start the dev server
- `npm run build` – type-check and build for production
- `npm run lint` – lint with oxlint

## Google Maps setup

The map needs a browser API key and a Map ID that carries the Waymate style.
Both go in `frontend/.env`, which git ignores. Never commit them.

1. In [Google Cloud Console](https://console.cloud.google.com/), create a project (for example "Waymate").
2. Link a billing account. Google Maps Platform requires one even for free-tier use.
   Set a budget alert under Billing → Budgets & alerts so you're told before any charge.
3. Under **APIs & Services → Library**, enable **Maps JavaScript API**.
   (Places API (New) and Routes API come later, with the autocomplete and routing features.)
4. Under **Google Maps Platform → Keys & Credentials**, create an API key, then restrict it:
   - Application restriction: **Websites**, add `http://localhost:5173/*`
   - API restriction: **Maps JavaScript API**
5. Under **Google Maps Platform → Map Styles**, click **Create style**, open the **JSON** tab,
   click **Upload JSON File** and pick [`google-maps-style.json`](google-maps-style.json)
   (or paste its contents). Click **Customize**, then **Save**, and name it "Waymate".
6. Under **Google Maps Platform → Map Management**, create a Map ID:
   name "Waymate web", type **JavaScript**, **Vector**. Open it and set its light-mode style to "Waymate".
7. Copy `.env.example` to `.env` and fill in `VITE_GOOGLE_MAPS_API_KEY` and `VITE_GOOGLE_MAPS_MAP_ID`,
   then restart `npm run dev`.

Style changes in Cloud Console can take a few minutes to show. Without a Map ID the map still
works with Google's default look.

## Map component

`src/components/map/` exports:

- `<WaymateMap>`: the full-screen map with the Waymate badge, loading and error states.
  `children` are drawn on the map; `overlay` is laid over it (buttons, panels).
- `<UserLocationMarker position accuracyMeters? />`: the "you are here" dot.
- `usePanTo()`: returns `(position, zoom?) => void`, usable in `children` or `overlay`.

Positions use the shared `LatLng` type from `src/lib/geo.ts`.
