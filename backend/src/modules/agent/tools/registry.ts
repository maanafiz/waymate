import { z } from 'zod'
import { NoRouteError, UpstreamError } from '../../../core/errors.js'
import type { ToolCall, ToolDefinition } from '../../../providers/llmProvider.js'
import type { ComputedRoute } from '../../../providers/routeProvider.js'
import type { TripDraft } from '../../../shared/tripDraft.js'
import type { ChatReply, KnownPlace } from '../agent.schemas.js'
import type { PlaceRegistry } from '../placeRegistry.js'

/** What a tool gets besides its arguments: the state of this turn. */
export interface RunContext {
  places: PlaceRegistry
  signal: AbortSignal
  /** The moment this turn started and the person's offset from UTC in minutes. Unset when they sent no local time. */
  localNow?: { at: Date; offset: number }
  /** The conversation's trip as this turn has changed it so far. Saved only when the turn succeeds. */
  trip: TripDraft
  /** Routes already computed this turn. */
  routes: Map<string, ComputedRoute>
  /** Notes that the turn got as far as a route to this place. */
  routed(destination: KnownPlace): void
  /** Call before each call to a map provider. Throws once this turn has used them all. */
  spend(): void
  /** Tells the person what Mate is doing. */
  status(text: string): void
}

export type ToolOutcome =
  /** What the model gets back, and what the run log may keep of it: counts and codes, never places or words. */
  | { output: unknown; log?: Record<string, string | number | null> }
  /** The tool could not do it. The model is told, and may try again or say so. */
  | { error: string; retryable: boolean }
  /** The arguments were wrong. The model may repair them, but not for ever. */
  | { invalid: string }
  /** A card for the person. The turn ends here. */
  | { end: ChatReply['parts'][number] }
  /** What Mate says, with any questions on a card. The turn ends here. */
  | { reply: { text: string; card?: ChatReply['parts'][number] } }

export interface Tool {
  name: string
  description: string
  parameters: Record<string, unknown>
  /** Ends the turn when it succeeds (reply, show_trip). Run after the other calls of the same round. */
  endsTurn?: boolean
  run(args: unknown, ctx: RunContext): Promise<ToolOutcome>
}

/** A tool whose arguments are checked against its schema before it runs. */
export function defineTool<Args>({
  name,
  description,
  status,
  endsTurn,
  args,
  run,
}: {
  name: string
  description: string
  /** Shown while it runs. */
  status?: string
  /** Ends the turn when it succeeds. */
  endsTurn?: boolean
  args: z.ZodType<Args>
  run(args: Args, ctx: RunContext): Promise<ToolOutcome>
}): Tool {
  const { $schema, ...parameters } = z.toJSONSchema(args, { io: 'input' })
  return {
    name,
    description,
    parameters,
    ...(endsTurn && { endsTurn }),
    async run(raw, ctx) {
      const parsed = args.safeParse(raw)
      if (!parsed.success) return { invalid: z.prettifyError(parsed.error) }
      if (status) ctx.status(status)
      return run(parsed.data, ctx)
    },
  }
}

/** Thrown by `spend` when this turn has no provider calls left. */
export class CallBudgetError extends Error {}

/** The tools the model may use. Anything not in the list is refused. */
export function createToolRegistry(tools: Tool[]) {
  const byName = new Map(tools.map((t) => [t.name, t]))
  return {
    definitions: tools.map(({ name, description, parameters }): ToolDefinition => ({ name, description, parameters })),
    has: (name: string) => byName.has(name),
    /** True for a tool that ends the turn when it succeeds. */
    endsTurn: (name: string) => byName.get(name)?.endsTurn === true,
    async run(call: ToolCall, ctx: RunContext): Promise<ToolOutcome> {
      const tool = byName.get(call.name)
      if (!tool) return { invalid: 'There is no tool with that name' }
      try {
        return await tool.run(call.args, ctx)
      } catch (err) {
        // The turn is over (out of time, or the person left): not the tool's failure.
        if (ctx.signal.aborted) throw err
        if (err instanceof UpstreamError) return { error: err.message, retryable: err.retryable }
        if (err instanceof NoRouteError) return { error: err.message, retryable: false }
        if (err instanceof CallBudgetError) {
          return { error: 'No more searches or routes this turn. Answer with what you have.', retryable: false }
        }
        throw err
      }
    },
  }
}

export type ToolRegistry = ReturnType<typeof createToolRegistry>
