import { randomUUID } from 'node:crypto'
import { ApiError, FunctionCallingConfigMode, GoogleGenAI, ThinkingLevel, type Content, type Part } from '@google/genai'
import { UpstreamError } from '../../core/errors.js'
import type { Logger } from '../../core/logger.js'
import { llmDeadline } from '../llm/deadline.js'
import type { LlmMessage, LlmProvider, ToolCall } from '../llmProvider.js'

const MAX_OUTPUT_TOKENS = 1000
/** Marks an id we made up because Gemini sent none. It is never sent back. */
const LOCAL_ID = 'local-'

function toContent(message: LlmMessage): Content {
  if (message.role === 'user') return { role: 'user', parts: [{ text: message.content }] }
  if (message.role === 'tool') {
    return {
      role: 'user',
      parts: message.results.map((r) => ({
        functionResponse: {
          ...(r.callId.startsWith(LOCAL_ID) ? {} : { id: r.callId }),
          name: r.name,
          response: r.isError ? { error: r.output } : { output: r.output },
        },
      })),
    }
  }
  // The model's own parts carry the thought signatures Gemini requires back with its function calls.
  if (message.providerState) return { role: 'model', parts: message.providerState as Part[] }
  const calls = (message.toolCalls ?? []).map((c) => ({ functionCall: { name: c.name, args: c.args as Record<string, unknown> } }))
  return { role: 'model', parts: [...(message.content || !calls.length ? [{ text: message.content }] : []), ...calls] }
}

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
    async reply({ instructions, messages, tools, requireTool }, { signal } = {}) {
      const deadline = llmDeadline(signal, firstTextMs, totalMs)
      let text = ''
      const add = (piece: string) => {
        if (!piece) return
        deadline.started()
        text += piece
      }
      const parts: Part[] = []
      const toolCalls: ToolCall[] = []
      let inputTokens = 0
      let outputTokens = 0
      let end: string | undefined
      try {
        const stream = await client.models.generateContentStream({
          model,
          contents: messages.map(toContent),
          config: {
            systemInstruction: instructions,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            maxOutputTokens: MAX_OUTPUT_TOKENS,
            ...(tools?.length
              ? {
                  tools: [{ functionDeclarations: tools.map((t) => ({ name: t.name, description: t.description, parametersJsonSchema: t.parameters })) }],
                  ...(requireTool && { toolConfig: { functionCallingConfig: { mode: FunctionCallingConfigMode.ANY } } }),
                }
              : {}),
            abortSignal: deadline.signal,
          },
        })
        for await (const chunk of stream) {
          // Read the parts ourselves: `chunk.text` warns on the console whenever there is a function call.
          for (const part of chunk.candidates?.[0]?.content?.parts ?? []) {
            parts.push(part)
            if (part.functionCall) {
              deadline.started()
              const { id, name, args } = part.functionCall
              toolCalls.push({ id: id || `${LOCAL_ID}${randomUUID()}`, name: name ?? '', args: args ?? {} })
            } else if (!part.thought) {
              add(part.text ?? '')
            }
          }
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

      if (!text.trim() && !toolCalls.length) {
        log.warn({ finishReason: end }, 'Model sent no text')
        throw new UpstreamError(502, 'PROVIDER_BAD_RESPONSE', false, "Mate couldn't answer that")
      }
      return { text: text.trim(), toolCalls, ...(toolCalls.length ? { providerState: parts } : {}), inputTokens, outputTokens }
    },
  }
}
