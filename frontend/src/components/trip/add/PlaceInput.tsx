import { useEffect, useId, useRef, useState, type ReactNode } from "react"
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover"
import { MapPin } from "lucide-react"
import type { RoutePoint } from "@/domain/route"
import type { PlaceSuggestion, usePlaces } from "./use-places"

const MIN_CHARS = 2
const DEBOUNCE_MS = 250
const MAX_ROWS = 5

/**
 * `point` (label and coordinates) is set once a suggestion is picked and its
 * location has loaded. Typing clears it: the app never guesses coordinates.
 */
export type PlaceValue = { text: string; placeId?: string; point?: RoutePoint }

type Places = ReturnType<typeof usePlaces>

/** A text field with a Google Places suggestion list. A place counts as chosen only when picked from the list. */
export function PlaceInput({
  value,
  onChange,
  places,
  icon,
  placeholder,
  ariaLabel,
  className,
  inputClassName,
  trailing,
  error,
  autoFocus,
}: {
  value: PlaceValue
  onChange: (v: PlaceValue) => void
  places: Places
  icon: ReactNode
  placeholder: string
  ariaLabel: string
  className: string
  inputClassName: string
  trailing?: ReactNode
  error?: string
  autoFocus?: boolean
}) {
  const listId = useId()
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState<PlaceSuggestion[]>([])
  // The query whose suggestions last finished loading.
  const [settled, setSettled] = useState<string | null>(null)
  const [active, setActive] = useState(0)
  // The picked place's location could not be loaded: ask the user to pick again.
  const [locateFailed, setLocateFailed] = useState(false)
  const token = useRef<google.maps.places.AutocompleteSessionToken | null>(null)
  const seq = useRef(0)

  const { status, suggest, newToken, locate } = places
  const live = status === "ready"
  const query = value.text.trim()
  const searching = live && !value.placeId && query.length >= MIN_CHARS
  const busy = searching && settled !== query

  useEffect(() => {
    if (!searching) return
    const mine = ++seq.current
    const t = window.setTimeout(async () => {
      token.current ??= newToken()
      try {
        const res = await suggest(query, token.current)
        if (mine !== seq.current) return
        setItems(res.slice(0, MAX_ROWS))
        setActive(0)
      } catch {
        // usePlaces has switched to plain text
      } finally {
        if (mine === seq.current) setSettled(query)
      }
    }, DEBOUNCE_MS)
    return () => {
      window.clearTimeout(t)
      setSettled(null)
    }
  }, [searching, query, suggest, newToken])

  async function pick(s: PlaceSuggestion) {
    token.current = null // a pick ends the session
    const mine = ++seq.current // typing again makes this pick stale
    setLocateFailed(false)
    onChange({ text: s.text, placeId: s.placeId })
    setOpen(false)
    try {
      const point = await locate(s)
      if (mine === seq.current) onChange({ text: s.text, placeId: s.placeId, point })
    } catch {
      if (mine !== seq.current) return
      setLocateFailed(true)
      onChange({ text: s.text })
    }
  }

  const showList = open && searching
  const hint =
    error ??
    (locateFailed
      ? "Couldn't get that place's location. Pick it again."
      : status === "unavailable" && query
        ? "Place search is unavailable, so places can't be added right now"
        : undefined)

  return (
    <div className="flex flex-col gap-1.5">
      <Popover open={showList}>
        <PopoverAnchor asChild>
          <div className={className}>
            {icon}
            <input
              className={inputClassName}
              placeholder={placeholder}
              aria-label={ariaLabel}
              role={live ? "combobox" : undefined}
              aria-expanded={live ? showList : undefined}
              aria-controls={live ? listId : undefined}
              aria-autocomplete={live ? "list" : undefined}
              aria-invalid={error ? true : undefined}
              autoComplete="off"
              autoFocus={autoFocus}
              value={value.text}
              onChange={(e) => {
                seq.current++ // drop a pick still loading its location
                setLocateFailed(false)
                setOpen(true)
                onChange({ text: e.target.value })
              }}
              onFocus={() => setOpen(true)}
              onBlur={() => setOpen(false)}
              onKeyDown={(e) => {
                if (!showList || items.length === 0) return
                if (e.key === "ArrowDown") {
                  e.preventDefault()
                  setActive((a) => (a + 1) % items.length)
                } else if (e.key === "ArrowUp") {
                  e.preventDefault()
                  setActive((a) => (a - 1 + items.length) % items.length)
                } else if (e.key === "Enter") {
                  e.preventDefault()
                  pick(items[active])
                } else if (e.key === "Escape") {
                  e.preventDefault()
                  setOpen(false)
                }
              }}
            />
            {trailing}
          </div>
        </PopoverAnchor>
        <PopoverContent
          align="start"
          className="w-(--radix-popover-trigger-width) gap-0 p-1"
          onOpenAutoFocus={(e) => e.preventDefault()}
          onPointerDown={(e) => e.preventDefault()} // keep focus in the input
        >
          <ul id={listId} role="listbox" aria-label="Place suggestions">
            {items.map((s, i) => (
              <li
                key={s.placeId}
                role="option"
                aria-selected={i === active}
                onMouseEnter={() => setActive(i)}
                onClick={() => pick(s)}
                className="flex min-h-12 cursor-pointer items-center gap-3 rounded-lg px-3 py-2 aria-selected:bg-muted"
              >
                <MapPin className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{s.name}</span>
                  {s.address && (
                    <span className="block truncate type-meta text-muted-foreground">{s.address}</span>
                  )}
                </span>
              </li>
            ))}
          </ul>
          {items.length === 0 && (
            <p className="px-3 py-3 type-body text-muted-foreground" role="status">
              {busy ? "Searching…" : "No places found"}
            </p>
          )}
        </PopoverContent>
      </Popover>
      {hint && (
        <p className="px-1 type-meta text-muted-foreground" role={error ? "alert" : undefined}>
          {hint}
        </p>
      )}
    </div>
  )
}
