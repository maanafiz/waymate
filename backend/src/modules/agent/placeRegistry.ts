import type { DraftPlace } from '../../shared/tripDraft.js'
import { Refused } from './refused.js'

/** The most places the browser keeps and sends back with the next message. */
export const MAX_KNOWN_PLACES = 10

/**
 * One message's places, by short ids (p1, p2, ...). The AI works with ids and never sees coordinates, so it cannot
 * make a place up. Ids are easy to guess, so a new one works only once the AI has read the result it came in.
 */
export function createPlaceRegistry(known: DraftPlace[]) {
  const byId = new Map<string, DraftPlace>()
  const unread = new Set<string>()
  const foundNow = new Set<string>()

  /** The same place keeps one id. */
  function add({ placeId, name, address, lat, lng }: DraftPlace): string {
    const existing = [...byId].find(([, p]) => p.placeId === placeId)
    if (existing) return existing[0]
    const id = `p${byId.size + 1}`
    // Cut to what the browser may send back.
    byId.set(id, { placeId, name: name.slice(0, 200), address: address.slice(0, 500), lat, lng })
    unread.add(id)
    foundNow.add(id)
    return id
  }

  known.forEach(add)
  unread.clear()
  foundNow.clear()

  return {
    add,
    get(id: string): DraftPlace {
      const place = byId.get(id)
      if (place && !unread.has(id)) return place
      throw new Refused(
        place
          ? `You have not read the result with "${id}" yet. Use the id after you have.`
          : `No place has the id "${id}". Use an id from search_places or CONTEXT.`,
      )
    },
    /** Found by a search in this message, not carried over from an earlier one. */
    isNew: (id: string) => foundNow.has(id),
    /** The AI is about to read this round's results. */
    markRead: () => unread.clear(),
    list: () => [...byId].map(([id, { name, address }]) => ({ id, name, address })),
    latest: () => [...byId.values()].slice(-MAX_KNOWN_PLACES),
  }
}

export type PlaceRegistry = ReturnType<typeof createPlaceRegistry>
