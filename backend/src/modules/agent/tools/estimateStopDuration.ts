// estimate_stop_duration: minutes a stop usually takes, from a fixed table in our code.
import { z } from 'zod'
import { defineTool } from './registry.js'

export const STOP_MINUTES = { fuel: 10, coffee: 15, pharmacy: 10, grocery: 25, food: 30, other: 15 } as const

export const stopKind = z.enum(Object.keys(STOP_MINUTES) as [keyof typeof STOP_MINUTES, ...(keyof typeof STOP_MINUTES)[]])

export const estimateStopDuration = () =>
  defineTool({
    name: 'estimate_stop_duration',
    description: 'How long a kind of stop usually takes. An estimate: say so.',
    args: z.object({ kind: stopKind }),
    run: async ({ kind }) => ({ output: { minutes: STOP_MINUTES[kind], isEstimate: true } }),
  })
