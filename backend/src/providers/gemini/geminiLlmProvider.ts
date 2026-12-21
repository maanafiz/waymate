import { ApiError, GoogleGenAI, ThinkingLevel } from '@google/genai'
import { UpstreamError } from '../../core/errors.js'
import type { Logger } from '../../core/logger.js'
import type { LlmProvider } from '../llmProvider.js'

/** The assessment's target: give up on the model after this long, retry included. */
const TIMEOUT_MS = 10_000
const MAX_OUTPUT_TOKENS = 1000

export function createGeminiLlmProvider({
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
  const client = new GoogleGenAI({
    apiKey,
    // The API-key service, whatever Google Cloud variables the machine has.
    vertexai: false,
    // One retry, like the OpenAI provider (the SDK's default is five attempts).
    httpOptions: { retryOptions: { attempts: 2, initialDelay: 0.5 }, fetch },
  })

  return {
    model,
    async reply({ instructions, messages }, signal) {
      const timeout = AbortSignal.timeout(timeoutMs)
      let response
      try {
        response = await client.models.generateContent({
          model,
          contents: messages.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
          config: {
            systemInstruction: instructions,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            maxOutputTokens: MAX_OUTPUT_TOKENS,
            abortSignal: signal ? AbortSignal.any([signal, timeout]) : timeout,
          },
        })
      } catch (err) {
        const status = err instanceof ApiError ? err.status : undefined
        // Status and error name only: provider messages can echo what the person typed.
        log.warn({ status, error: (err as Error).name, timedOut: timeout.aborted }, 'Model call failed')
        if (timeout.aborted) throw new UpstreamError(504, 'PROVIDER_TIMEOUT', true, 'Mate took too long to answer')
        // No status means we never got an answer (network).
        if (status === undefined || status === 429 || status >= 500) {
          throw new UpstreamError(503, 'PROVIDER_UNAVAILABLE', true, 'Mate is not available right now')
        }
        throw new UpstreamError(502, 'PROVIDER_BAD_RESPONSE', false, 'Mate is not available right now')
      }

      const text = response.text?.trim()
      if (!text) {
        log.warn({ finishReason: response.candidates?.[0]?.finishReason }, 'Model sent no text')
        throw new UpstreamError(502, 'PROVIDER_BAD_RESPONSE', false, "Mate couldn't answer that")
      }
      const usage = response.usageMetadata
      return { text, inputTokens: usage?.promptTokenCount ?? 0, outputTokens: usage?.candidatesTokenCount ?? 0 }
    },
  }
}
