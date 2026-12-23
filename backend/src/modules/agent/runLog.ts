// One record per agent run: rounds, tool calls, latency, tokens, outcome. Never what was said or where.
import type { Database } from '../../core/db/kysely.js'

/** How a turn ended. */
export type RunOutcome =
  | 'answered'
  | 'asked'
  | 'proposed'
  | 'timeout'
  | 'cancelled'
  | 'limit'
  | 'bad_args'
  | 'model_error'
  | 'error'

export interface AgentRun {
  userId: string
  conversationId: string
  promptVersion: string
  model: string
  rounds: number
  /**
   * Names of our tools only, with no arguments. A search adds what it found as counts and codes (match, results,
   * note), never places or words. A `code_card` entry means code showed the choices the model left open.
   */
  toolCalls: ({ name: string; ok: boolean; ms: number } & Record<string, string | number | boolean | null>)[]
  inputTokens: number
  outputTokens: number
  latencyMs: number
  outcome: RunOutcome
  errorCode: string | null
}

export interface RunLogStore {
  save(run: AgentRun): Promise<void>
}

export function createRunLogStore(db: Database): RunLogStore {
  return {
    async save(run) {
      await db
        .insertInto('agentRuns')
        .values({ ...run, toolCalls: JSON.stringify(run.toolCalls) })
        .execute()
    },
  }
}
