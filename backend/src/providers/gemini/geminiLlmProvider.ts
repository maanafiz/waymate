import { ApiError, GoogleGenAI, ThinkingLevel } from '@google/genai'
import { UpstreamError } from '../../core/errors.js'
import type { Logger } from '../../core/logger.js'
import { llmDeadline } from '../llmDeadline.js'
import type { LlmProvider } from '../llmProvider.js'

const MAX_OUTPUT_TOKENS = 1000

export function createGeminiLlmProvider({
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
  const client = new GoogleGenAI({
    apiKey,
    // The API-key service, whatever Google Cloud variables the machine has.
    vertexai: false,
    // One retry, like the OpenAI provider (the SDK's default is five attempts).
    httpOptions: { retryOptions: { attempts: 2, initialDelay: 0.5 }, fetch },
  })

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
        const stream = await client.models.generateContentStream({
          model,
          contents: messages.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
          config: {
            systemInstruction: instructions,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            maxOutputTokens: MAX_OUTPUT_TOKENS,
            abortSignal: deadline.signal,
          },
        })
        for await (const chunk of stream) {
          add(chunk.text ?? '')
          end = chunk.candidates?.[0]?.finishReason ?? end
          inputTokens = chunk.usageMetadata?.promptTokenCount ?? inputTokens
          outputTokens = chunk.usageMetadata?.candidatesTokenCount ?? outputTokens
        }
        // A dropped stream looks finished: without a finish reason it is not an answer.
        if (deadline.signal.aborted || !end) throw new Error('Model stream was cut off')
      } catch (err) {
        const status = err instanceof ApiError ? err.status : undefined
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
        log.warn({ finishReason: end }, 'Model sent no text')
        throw new UpstreamError(502, 'PROVIDER_BAD_RESPONSE', false, "Mate couldn't answer that")
      }
      return { text: text.trim(), inputTokens, outputTokens }
    },
  }
}
