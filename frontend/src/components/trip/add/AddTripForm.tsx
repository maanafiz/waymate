import { useState } from "react"
import { TripSurface } from "@/components/shared/TripSurface"
import { Button } from "@/components/ui/button"
import { Field } from "./Field"
import { fieldClass, rowFieldClass, rowInputClass } from "./form-style"
import { FromField } from "./FromField"
import { PlaceInput, type PlaceValue } from "./PlaceInput"
import { isPlaceChosen } from "./place-validation"
import { StopsEditor } from "./StopsEditor"
import { TimelineRow } from "./TimelineRow"
import { TimePicker } from "./TimePicker"
import { usePlaces } from "./use-places"
import { CURRENT_LOCATION, type TripRequest } from "@/domain/trip"
import type { FieldErrors } from "@/api/client"
import type { AddressStatus } from "@/hooks/use-reverse-geocode"
import type { LatLng } from "@/lib/geo"
import type { TripDraft } from "./use-trip-draft"

export function AddTripForm({
  draft,
  onSubmit,
  position,
  gpsBlocked,
  focusFrom,
  serverErrors,
  gpsAddress,
  gpsAddressStatus,
}: {
  draft: TripDraft
  onSubmit: (req: TripRequest) => void
  /** The device's latest position, or null until there is a fix. */
  position: LatLng | null
  /** Location is denied or unavailable, so From must be typed. */
  gpsBlocked?: boolean
  /** Start with From open for typing and focused (e.g. from the location banner). */
  focusFrom?: boolean
  /** What the server rejected last time, by field. Cleared per field as the person edits it. */
  serverErrors?: FieldErrors
  /** The street address of `position`, once looked up. */
  gpsAddress: string | null
  gpsAddressStatus: AddressStatus
}) {
  const places = usePlaces(position)
  const { from, setFrom, typedFrom, setTypedFrom, to, setTo, stops, setStops, arriveBy, setArriveBy, newStopId } = draft
  const [tried, setTried] = useState(false)
  const [rejected, setRejected] = useState<FieldErrors>(serverErrors ?? {})
  const clear = (match: (key: string) => boolean) =>
    setRejected((r) => Object.fromEntries(Object.entries(r).filter(([k]) => !match(k) && k !== "form")))
  const useGps = !typedFrom && !gpsBlocked

  const ok = (p: PlaceValue) => isPlaceChosen(p)
  const canSubmit = (useGps ? !!position : ok(from)) && ok(to) && stops.every(ok)
  const pickError = (p: PlaceValue, key: string) =>
    tried && p.text.trim() && !ok(p) ? "Choose a place from the list" : rejected[key]

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault()
        setTried(true)
        const start = useGps && position ? { label: gpsAddress ?? CURRENT_LOCATION, ...position, gps: true } : from.point
        if (!canSubmit || !start || !to.point) return
        const stopPoints = stops.flatMap((s) =>
          s.point ? [s.minutes === undefined ? s.point : { ...s.point, minutes: s.minutes }] : [],
        )
        onSubmit({
          from: start,
          to: to.point,
          stops: stopPoints,
          arriveBy: arriveBy || undefined,
        })
      }}
    >
      <TripSurface>
        <TimelineRow>
          <FromField
            places={places}
            value={from}
            onChange={(v) => {
              clear((k) => k === "from")
              setFrom(v)
            }}
            error={pickError(from, "from")}
            useGps={useGps}
            locating={!position}
            address={gpsAddress}
            addressStatus={gpsAddressStatus}
            gpsBlocked={gpsBlocked}
            startFocused={focusFrom}
            onType={() => setTypedFrom(true)}
            onUseGps={() => {
              setTypedFrom(false)
              setFrom({ text: "" })
            }}
          />
        </TimelineRow>

        <StopsEditor
          places={places}
          stops={stops}
          onChange={(next) => {
            clear((k) => k.startsWith("stops."))
            setStops(next)
          }}
          newStopId={newStopId}
          pickError={pickError}
        />

        <TimelineRow last>
          <PlaceInput
            className={rowFieldClass}
            inputClassName={rowInputClass}
            icon={null}
            placeholder="Where to?"
            ariaLabel="To"
            places={places}
            value={to}
            onChange={(v) => {
              clear((k) => k === "to")
              setTo(v)
            }}
            error={pickError(to, "to")}
          />
        </TimelineRow>
      </TripSurface>

      <Field label="Arrive by">
        <TimePicker
          value={arriveBy}
          onChange={(v) => {
            clear((k) => k === "arriveBy")
            setArriveBy(v)
          }}
          label="Arrive by"
          className={fieldClass}
        />
        {rejected.arriveBy && (
          <p className="px-1 type-meta text-destructive" role="alert">
            {rejected.arriveBy}
          </p>
        )}
      </Field>

      {rejected.form && (
        <p className="type-body text-destructive" role="alert">
          {rejected.form}
        </p>
      )}

      <Button type="submit" size="lg" className="mt-2 h-14 rounded-2xl" disabled={!canSubmit}>
        Find route
      </Button>
    </form>
  )
}
