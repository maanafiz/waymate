import type { LatLng } from '../../shared/geo.js'
import type { KnownPlace } from './agent.schemas.js'

/** The id for where the person is now. The other ids are p1, p2, ... */
export const HERE = 'here'

/**
 * One turn's map of place ids to real places: the ones the client sent back and the ones tools find.
 * The model passes ids, never coordinates, so it cannot make a place up.
 */
export function createPlaceRegistry(location?: LatLng, known: KnownPlace[] = [], address?: string | null) {
  const byId = new Map<string, KnownPlace>()
  const ids = new Map<string, string>()
  /** Ids in the order last used, oldest first. */
  const used = new Set<string>()
  const touch = (id: string) => {
    used.delete(id)
    used.add(id)
  }

  /** The same place keeps one id. */
  function add(place: KnownPlace): string {
    const id = ids.get(place.placeId) ?? `p${byId.size + 1}`
    ids.set(place.placeId, id)
    byId.set(id, {
      placeId: place.placeId,
      // Cut to what the client may send back.
      name: place.name.trim().slice(0, 200) || 'Unnamed place',
      address: place.address.slice(0, 500),
      lat: place.lat,
      lng: place.lng,
    })
    touch(id)
    return id
  }

  const knownIds = known.map(add)
  // The client lists the most relevant first, so those count as used last.
  for (const id of [...knownIds].reverse()) touch(id)

  return {
    location,
    /** The street address at `location`, when it could be looked up. */
    address: address?.slice(0, 200) || undefined,
    add,
    /** A trip's start: an id, or `here` for where the person is now. */
    start(id: string) {
      if (id !== HERE) {
        const place = this.get(id)
        return place && { label: place.name, lat: place.lat, lng: place.lng, gps: false }
      }
      // The placeholder is only for when the address lookup failed: a start still needs a label.
      return location && { label: this.address || 'Current location', lat: location.lat, lng: location.lng, gps: true }
    },
    /** The place behind an id, or undefined for an id no one handed out. `here` is not in this list. */
    get(id: string): KnownPlace | undefined {
      const place = byId.get(id)
      if (place) touch(id)
      return place
    },
    /** The places used last, newest first. */
    recent: (limit: number): KnownPlace[] => [...used].reverse().slice(0, limit).map((id) => byId.get(id)!),
    /** Every place with its id, for the model's context. */
    list: () => [...byId].map(([id, place]) => ({ id, name: place.name, address: place.address })),
  }
}

export type PlaceRegistry = ReturnType<typeof createPlaceRegistry>
