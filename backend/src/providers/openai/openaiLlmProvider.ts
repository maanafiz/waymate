import OpenAI, { APIError } from 'openai'
import { UpstreamError } from '../../core/errors.js'
import type { Logger } from '../../core/logger.js'
import { llmDeadline } from '../llmDeadline.js'
import type { LlmProvider } from '../llmProvider.js'

const MAX_OUTPUT_TOKENS = 1000

export function createOpenAiLlmProvider({
  apiKey,
  model,
  log,
  firstTextMs,
  totalMs,
  fetch,
}: {
  apiKey: string
  model: string
  log: Logger
  firstTextMs?: number
  totalMs?: number
  /** Tests pass a fake. */
  fetch?: typeof globalThis.fetch
}): LlmProvider {
  const client = new OpenAI({ apiKey, maxRetries: 1, fetch })

  return {
    model,
    async reply({ instructions, messages }, { signal, onText } = {}) {
      const deadline = llmDeadline(signal, firstTextMs, totalMs)
      let text = ''
      const add = (piece: string) => {
        if (!piece) return
        deadline.started()
        text += piece
        onText?.(piece)
      }
      let inputTokens = 0
      let outputTokens = 0
      let end: string | undefined
      try {
        const stream = await client.responses.create(
          {
            model,
            instructions,
            input: messages,
            // Do not keep the conversation on OpenAI's side: our database is the only history.
            store: false,
            stream: true,
            reasoning: { effort: 'low' },
            max_output_tokens: MAX_OUTPUT_TOKENS,
          },
          { signal: deadline.signal },
        )
        for await (const event of stream) {
          if (event.type === 'response.output_text.delta') add(event.delta)
          else if (event.type === 'response.completed' || event.type === 'response.incomplete') {
            end = event.response.status
            inputTokens = event.response.usage?.input_tokens ?? 0
            outputTokens = event.response.usage?.output_tokens ?? 0
          } else if (event.type === 'response.failed' || event.type === 'error') {
            throw new Error('Model stream failed')
          }
        }
        // The SDK ends an aborted stream quietly, and a dropped one looks finished: neither is an answer.
        if (deadline.signal.aborted || !end) throw new Error('Model stream was cut off')
      } catch (err) {
        const status = err instanceof APIError ? err.status : undefined
        // Status and error name only: provider messages can echo what the person typed.
        log.warn({ status, error: (err as Error).name, timedOut: deadline.timedOut }, 'Model call failed')
        if (deadline.timedOut) throw new UpstreamError(504, 'PROVIDER_TIMEOUT', true, 'Mate took too long to answer')
        // No status means we never got an answer (network).
        if (status === undefined || status === 429 || status >= 500) {
          throw new UpstreamError(503, 'PROVIDER_UNAVAILABLE', true, 'Mate is not available right now')
        }
        throw new UpstreamError(502, 'PROVIDER_BAD_RESPONSE', false, 'Mate is not available right now')
      } finally {
        deadline.done()
      }

      if (!text.trim()) {
        log.warn({ responseStatus: end }, 'Model sent no text')
        throw new UpstreamError(502, 'PROVIDER_BAD_RESPONSE', false, "Mate couldn't answer that")
      }
      return { text: text.trim(), inputTokens, outputTokens }
    },
  }
}
