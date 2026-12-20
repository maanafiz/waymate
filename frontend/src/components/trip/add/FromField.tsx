import { useState } from "react"
import { LocateFixed } from "lucide-react"

import { fieldClass, placeInputClass } from "./form-style"
import { Field } from "./Field"
import { PlaceInput, type PlaceValue } from "./PlaceInput"
import type { usePlaces } from "./use-places"

/**
 * The From field. It shows "Current location" (GPS) until the user taps it to
 * type an address, and offers a way back to GPS when location is available.
 */
export function FromField({
  places,
  value,
  onChange,
  error,
  useGps,
  locating,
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
  /** Location is denied or unavailable, so there is no way back to GPS. */
  gpsBlocked?: boolean
  /** Focus the typed field when it first appears (e.g. from the location banner). */
  startFocused?: boolean
  /** The user tapped the GPS field to type an address instead. */
  onType: () => void
  onUseGps: () => void
}) {
  const [focusOnType, setFocusOnType] = useState(!!startFocused && !value.text)

  return (
    <Field label="From">
      {useGps ? (
        <button
          type="button"
          aria-label="From: current location. Tap to type an address"
          className={`${fieldClass} w-full text-left font-normal`}
          onClick={() => {
            setFocusOnType(true)
            onType()
          }}
        >
          <LocateFixed className="size-4 text-primary" />
          <span className="flex-1">Current location</span>
          <span className="rounded-full bg-secondary px-2 py-0.5 type-meta font-semibold text-primary">
            {locating ? "Waiting for GPS" : "GPS"}
          </span>
        </button>
      ) : (
        <>
          <PlaceInput
            className={fieldClass}
            inputClassName={placeInputClass}
            icon={<LocateFixed className="size-4 text-primary" />}
            placeholder="Enter starting address"
            ariaLabel="From"
            places={places}
            value={value}
            onChange={onChange}
            error={error}
            autoFocus={focusOnType}
          />
          {!gpsBlocked && (
            <button
              type="button"
              className="self-start px-1 type-meta font-semibold text-primary"
              onClick={onUseGps}
            >
              Use current location
            </button>
          )}
        </>
      )}
    </Field>
  )
}
