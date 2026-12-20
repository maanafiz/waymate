# Frontend rules

React + TypeScript + Vite, Tailwind CSS v4, shadcn/ui. Use the `@/` import alias and `cn` from `@/lib/utils`.

## Components

- Before hand-building a UI piece, check whether shadcn has it (Skeleton, Badge, Empty, Alert, Spinner, Sonner, Dialog, Select, Tooltip...). If so, add it to `components/ui/` and use it.
- If the same class string appears in two places, extract it into a component.
- Skip a shadcn component when you would have to override most of its styles (for example `Card`), or when its behavior is wrong for the job (`Sheet` and `Dialog` are modal; the side `Panel` must leave the map usable).
- Every file in `components/ui/` must be imported somewhere. Delete starter components nobody uses.
- Shared components are presentational: they take plain data and slots (`title`, `timing`, `footer`) and own no actions. A prop that only one caller needs means the design is wrong; give the component a clearer input instead.
- Use theme tokens (`bg-card`, `ring-border`, `text-muted-foreground`), not raw colors.

## Type

- One font (Geist) and one scale, defined in `src/index.css`: `type-display`, `type-title`, `type-heading`, `type-input`, `type-body`, `type-meta`. Use only these for text size; no `text-xs`, `text-sm`, `text-base`, `text-lg` or pixel sizes in app code (the `components/ui/` primitives and the logo wordmark excepted).
- Body text is the default (`type-body` on `body`). Weights: 400 text, 500 chips and buttons, 600 headings, labels and key times. No `font-bold` on words; `type-display` is the only bold.
- Don't mix two `type-*` classes on one element, and don't pass one through `className` to a component that already sets one: `cn` can't tell which should win.

## React

- Don't call setState synchronously in an effect. Derive the value during render, or split fetching from resetting.
- Don't create components during render.
- Don't poll with an interval for something that happens at a known time; schedule one timeout.
- No memoization without a measured reason.
- Avoid non-null assertions (`!`); narrow with a local constant.
- Derive values from the source data (totals, arrival times) instead of passing them in. Model states as a union (`now | scheduled | completed`), not as a timestamp compared with a live clock.
- Use the shared time helpers (`components/trip/time.ts`). Format dates and times with the browser's locale, never a hard-coded one.

## Mock data

Anything fake is labelled `MOCK` (`mockChatAgent`) and sits behind an interface (`ChatAgent`), so the real service replaces it without UI changes. Trips, routes and History have no mock: they always use the backend. Keep it that way.

## Removing code

When a feature goes, delete its props, helpers, types, imports and CSS in the same change, then grep for leftovers.

## Before merging

All four must pass: `npx tsc -b`, `npx oxlint` (zero warnings), `npm test` (vitest) and `npm run build`. Tests cover logic only (message-part guard, `useChat`, time helpers); say what you did not check in the browser.

The Google Maps key only works on `http://localhost:5173`; test the map there.

No accessibility work unless Mirza asks.
