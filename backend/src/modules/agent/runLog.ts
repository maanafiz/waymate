// One record per agent run: rounds, tool calls, latency, tokens, outcome. Never what was said or where.
import type { Database } from '../../core/db/kysely.js'
import type { Logger } from '../../core/logger.js'

/** How a turn ended. */
export type RunOutcome = 'answered' | 'asked' | 'proposed' | 'timeout' | 'cancelled' | 'limit' | 'bad_args' | 'model_error' | 'error'

/** Filled in while the turn goes on, so a failed turn has its counts too. */
export interface AgentRun {
  userId: string
  conversationId: string
  promptVersion: string
  model: string
  rounds: number
  /** Names of our tools only, never what was asked of them. */
  toolCalls: { name: string; ok: boolean; ms: number }[]
  inputTokens: number
  outputTokens: number
  latencyMs: number
  outcome: RunOutcome
  errorCode: string | null
}

export const newRun = (about: Pick<AgentRun, 'userId' | 'conversationId' | 'promptVersion' | 'model'>): AgentRun => ({
  ...about,
  rounds: 0,
  toolCalls: [],
  inputTokens: 0,
  outputTokens: 0,
  latencyMs: 0,
  outcome: 'error',
  errorCode: null,
})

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

/** Writes the run down. A turn must not fail because that did not work. */
export async function recordRun(run: AgentRun, store: RunLogStore, log: Logger) {
  const { userId: _user, conversationId: _conversation, ...counts } = run
  log.info(counts, 'Chat turn')
  try {
    await store.save(run)
  } catch (err) {
    // The name and code only: a database message can repeat the row.
    const { name, code } = err as Error & { code?: string }
    log.warn({ error: name, code }, 'Run log not saved')
  }
}
