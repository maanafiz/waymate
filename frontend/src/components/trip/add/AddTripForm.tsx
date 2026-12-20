import { useState } from "react"
import { MapPin } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Field } from "./Field"
import { fieldClass, placeInputClass } from "./form-style"
import { FromField } from "./FromField"
import { PlaceInput, type PlaceValue } from "./PlaceInput"
import { isPlaceChosen } from "./place-validation"
import { StopsEditor } from "./StopsEditor"
import { TimePicker } from "./TimePicker"
import { usePlaces } from "./use-places"
import type { TripRequest } from "@/domain/trip"
import type { TripDraft } from "./use-trip-draft"

export function AddTripForm({
  draft,
  onSubmit,
  gpsBlocked,
  focusFrom,
}: {
  draft: TripDraft
  onSubmit: (req: TripRequest) => void
  /** Location is denied or unavailable, so From must be typed. */
  gpsBlocked?: boolean
  /** Start with From open for typing and focused (e.g. from the location banner). */
  focusFrom?: boolean
}) {
  const places = usePlaces()
  const { from, setFrom, typedFrom, setTypedFrom, to, setTo, stops, setStops, arriveBy, setArriveBy, newStopId } = draft
  const [tried, setTried] = useState(false)
  const useGps = !typedFrom && !gpsBlocked

  const ok = (p: PlaceValue) => isPlaceChosen(p, places.status === "ready")
  const canSubmit = (useGps || ok(from)) && ok(to) && stops.every(ok)
  const pickError = (p: PlaceValue) =>
    tried && p.text.trim() && !ok(p) ? "Choose a place from the list" : undefined

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault()
        setTried(true)
        if (!canSubmit) return
        onSubmit({
          from: useGps ? null : from.text.trim(),
          to: to.text.trim(),
          stops: stops.map((s) => s.text.trim()),
          arriveBy: arriveBy || undefined,
        })
      }}
    >
      <FromField
        places={places}
        value={from}
        onChange={setFrom}
        error={pickError(from)}
        useGps={useGps}
        gpsBlocked={gpsBlocked}
        startFocused={focusFrom}
        onType={() => setTypedFrom(true)}
        onUseGps={() => {
          setTypedFrom(false)
          setFrom({ text: "" })
        }}
      />

      <Field label="To">
        <PlaceInput
          className={fieldClass}
          inputClassName={placeInputClass}
          icon={<MapPin className="size-4 text-primary" />}
          placeholder="Enter destination"
          ariaLabel="To"
          places={places}
          value={to}
          onChange={setTo}
          error={pickError(to)}
        />
      </Field>

      <StopsEditor
        places={places}
        stops={stops}
        onChange={setStops}
        newStopId={newStopId}
        pickError={pickError}
      />

      <Field label="Arrive by">
        <TimePicker value={arriveBy} onChange={setArriveBy} label="Arrive by" className={fieldClass} />
      </Field>

      <Button type="submit" size="lg" className="mt-2 h-14 rounded-2xl text-base" disabled={!canSubmit}>
        Find route
      </Button>
    </form>
  )
}
