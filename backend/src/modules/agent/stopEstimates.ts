// How long a kind of stop usually takes: a fixed table in our code, never asked of the model.
// It fills in stops the person gave no time for (compute_route) and pre-fills the trip times card.
import { z } from 'zod'

export const STOP_MINUTES = { fuel: 10, coffee: 15, pharmacy: 10, grocery: 25, food: 30, other: 15 } as const

export const stopKind = z.enum(Object.keys(STOP_MINUTES) as [keyof typeof STOP_MINUTES, ...(keyof typeof STOP_MINUTES)[]])
