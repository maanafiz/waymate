import OpenAI, { APIError } from 'openai'
import { UpstreamError } from '../../core/errors.js'
import type { Logger } from '../../core/logger.js'
import type { LlmProvider } from '../llmProvider.js'

/** The assessment's target: give up on the model after this long, retry included. */
const TIMEOUT_MS = 10_000
const MAX_OUTPUT_TOKENS = 1000

export function createOpenAiLlmProvider({
  apiKey,
  model,
  log,
  timeoutMs = TIMEOUT_MS,
  fetch,
}: {
  apiKey: string
  model: string
  log: Logger
  timeoutMs?: number
  /** Tests pass a fake. */
  fetch?: typeof globalThis.fetch
}): LlmProvider {
  const client = new OpenAI({ apiKey, maxRetries: 1, fetch })

  return {
    model,
    async reply({ instructions, messages }, signal) {
      const timeout = AbortSignal.timeout(timeoutMs)
      let response
      try {
        response = await client.responses.create(
          {
            model,
            instructions,
            input: messages,
            // Do not keep the conversation on OpenAI's side: our database is the only history.
            store: false,
            reasoning: { effort: 'low' },
            max_output_tokens: MAX_OUTPUT_TOKENS,
          },
          { signal: signal ? AbortSignal.any([signal, timeout]) : timeout },
        )
      } catch (err) {
        const status = err instanceof APIError ? err.status : undefined
        // Status and error name only: provider messages can echo what the person typed.
        log.warn({ status, error: (err as Error).name, timedOut: timeout.aborted }, 'Model call failed')
        if (timeout.aborted) throw new UpstreamError(504, 'PROVIDER_TIMEOUT', true, 'Mate took too long to answer')
        // No status means we never got an answer (network).
        if (status === undefined || status === 429 || status >= 500) {
          throw new UpstreamError(503, 'PROVIDER_UNAVAILABLE', true, 'Mate is not available right now')
        }
        throw new UpstreamError(502, 'PROVIDER_BAD_RESPONSE', false, 'Mate is not available right now')
      }

      const text = response.output_text?.trim()
      if (!text) {
        log.warn({ responseStatus: response.status }, 'Model sent no text')
        throw new UpstreamError(502, 'PROVIDER_BAD_RESPONSE', false, "Mate couldn't answer that")
      }
      return { text, inputTokens: response.usage?.input_tokens ?? 0, outputTokens: response.usage?.output_tokens ?? 0 }
    },
  }
}
