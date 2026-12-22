// How long a stop usually takes and what a place is for: fixed tables in our code, never asked of the model.
// The estimates fill in stops the person gave no time for and pre-fill the trip times card.
import type { StopPurpose } from '../../shared/tripDraft.js'

export const STOP_MINUTES: Record<StopPurpose, number> = { fuel: 10, coffee: 15, pharmacy: 10, grocery: 25, food: 30, other: 15 }

const PURPOSE_BY_TYPE: Record<string, StopPurpose> = {
  gas_station: 'fuel',
  cafe: 'coffee',
  coffee_shop: 'coffee',
  pharmacy: 'pharmacy',
  drugstore: 'pharmacy',
  supermarket: 'grocery',
  grocery_store: 'grocery',
  restaurant: 'food',
  food: 'food',
}

/** What a place is likely for, from the place provider's type: "gas_station" is fuel, any "..._restaurant" is food. */
export const purposeOf = (type: string | null): StopPurpose =>
  !type ? 'other' : (PURPOSE_BY_TYPE[type] ?? (type.endsWith('_restaurant') ? 'food' : 'other'))
