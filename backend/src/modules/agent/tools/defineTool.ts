import { z } from 'zod'
import type { ToolDefinition } from '../../../providers/llmProvider.js'
import { Refused } from '../refused.js'
import type { Turn } from '../turn.js'

export interface Tool {
  definition: ToolDefinition
  /** Returns what the AI gets back. Throws Refused when the call makes no sense. */
  run(args: unknown, turn: Turn): Promise<unknown>
}

/** A tool whose arguments are checked before it runs. Give it a strict schema, so an invented field is refused, not dropped. */
export function defineTool<Args>({
  name,
  description,
  args,
  run,
}: {
  name: string
  description: string
  args: z.ZodType<Args>
  run(args: Args, turn: Turn): Promise<unknown>
}): Tool {
  const { $schema, ...parameters } = z.toJSONSchema(args, { io: 'input' })
  return {
    definition: { name, description, parameters },
    async run(raw, turn) {
      const parsed = args.safeParse(raw)
      if (!parsed.success) throw new Refused(z.prettifyError(parsed.error))
      return run(parsed.data, turn)
    },
  }
}
