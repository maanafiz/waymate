import { useState } from "react"
import { LocateFixed } from "lucide-react"

import { rowFieldClass, rowInputClass } from "./form-style"
import { PlaceInput, type PlaceValue } from "./PlaceInput"
import type { usePlaces } from "./use-places"
import type { AddressStatus } from "@/hooks/use-reverse-geocode"

/**
 * The From field. It shows the street address of the GPS fix (or "Current
 * location" until it is known) until the user taps it to type an address, and offers a way back to GPS when location is available.
 */
export function FromField({
  places,
  value,
  onChange,
  error,
  useGps,
  locating,
  address,
  addressStatus,
  gpsBlocked,
  startFocused,
  onType,
  onUseGps,
}: {
  places: ReturnType<typeof usePlaces>
  value: PlaceValue
  onChange: (v: PlaceValue) => void
  error?: string
  /** True while From means the device's location. */
  useGps: boolean
  /** There is no GPS fix yet, so a trip cannot start from here. */
  locating?: boolean
  /** The street address of the GPS fix, or null while looking it up or if that failed. */
  address: string | null
  addressStatus: AddressStatus
  /** Location is denied or unavailable, so there is no way back to GPS. */
  gpsBlocked?: boolean
  /** Focus the typed field when it first appears (e.g. from the location banner). */
  startFocused?: boolean
  /** The user tapped the GPS field to type an address instead. */
  onType: () => void
  onUseGps: () => void
}) {
  const [focusOnType, setFocusOnType] = useState(!!startFocused && !value.text)

  const gpsIcon = "flex size-10 shrink-0 items-center justify-center rounded-xl border border-border"

  if (useGps)
    return (
      <div className="flex min-h-10 items-center gap-2">
        <button
          type="button"
          aria-label={`From: ${address ?? "current location"}. Tap to type an address`}
          className="min-h-10 min-w-0 flex-1 truncate text-left type-row-input"
          onClick={() => {
            setFocusOnType(true)
            onType()
          }}
        >
          {address ?? "Current location"}
        </button>
        {(locating || addressStatus === "loading") && (
          <span className="shrink-0 type-meta font-semibold text-primary" role="status">
            {locating ? "Waiting for GPS" : "Locating…"}
          </span>
        )}
        <span role="img" aria-label="Using current location" className={`${gpsIcon} bg-secondary text-primary`}>
          <LocateFixed className="size-4" />
        </span>
      </div>
    )

  return (
    <div className="flex items-start gap-2">
      <div className="min-w-0 flex-1">
        <PlaceInput
          className={rowFieldClass}
          inputClassName={rowInputClass}
          icon={null}
          placeholder="Enter starting address"
          ariaLabel="From"
          places={places}
          value={value}
          onChange={onChange}
          error={error}
          autoFocus={focusOnType}
        />
      </div>
      {!gpsBlocked && (
        <button
          type="button"
          aria-label="Use current location"
          title="Use current location"
          className={`${gpsIcon} bg-card text-muted-foreground hover:text-primary`}
          onClick={onUseGps}
        >
          <LocateFixed className="size-4" />
        </button>
      )}
    </div>
  )
}
