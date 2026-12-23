import OpenAI, { APIError } from 'openai'
import type { ResponseInputItem, ResponseOutputItem } from 'openai/resources/responses/responses'
import { UpstreamError } from '../../core/errors.js'
import type { Logger } from '../../core/logger.js'
import { llmDeadline } from '../llm/deadline.js'
import type { LlmMessage, LlmProvider, ToolCall } from '../llmProvider.js'

const MAX_OUTPUT_TOKENS = 1000

function toInput(message: LlmMessage): ResponseInputItem[] {
  if (message.role === 'user') return [{ role: 'user', content: message.content }]
  if (message.role === 'tool') {
    return message.results.map((r) => ({
      type: 'function_call_output',
      call_id: r.callId,
      output: JSON.stringify(r.isError ? { error: r.output } : (r.output ?? null)),
    }))
  }
  // The model's own items, reasoning included: with `store: false` OpenAI remembers nothing between calls.
  if (message.providerState) return message.providerState as ResponseInputItem[]
  const calls: ResponseInputItem[] = (message.toolCalls ?? []).map((c) => ({
    type: 'function_call',
    call_id: c.id,
    name: c.name,
    arguments: JSON.stringify(c.args ?? {}),
  }))
  return message.content || !calls.length ? [{ role: 'assistant', content: message.content }, ...calls] : calls
}

/** Arguments that are not JSON stay a string, so validating them fails and the model can be told. */
function parseArguments(raw: string): unknown {
  try {
    return JSON.parse(raw)
  } catch {
    return raw
  }
}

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
    async reply({ instructions, messages, tools, requireTool }, { signal } = {}) {
      const deadline = llmDeadline(signal, firstTextMs, totalMs)
      let text = ''
      const add = (piece: string) => {
        if (!piece) return
        deadline.started()
        text += piece
      }
      const items: ResponseOutputItem[] = []
      const toolCalls: ToolCall[] = []
      let inputTokens = 0
      let outputTokens = 0
      let end: string | undefined
      try {
        const stream = await client.responses.create(
          {
            model,
            instructions,
            input: messages.flatMap(toInput),
            ...(tools?.length
              ? {
                  tools: tools.map((t) => ({ type: 'function' as const, name: t.name, description: t.description, parameters: t.parameters, strict: false })),
                  // Without this the reasoning cannot be sent back with the tool results.
                  include: ['reasoning.encrypted_content' as const],
                  ...(requireTool && { tool_choice: 'required' as const }),
                }
              : {}),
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
          else if (event.type === 'response.output_item.added') {
            if (event.item.type === 'function_call') deadline.started()
          } else if (event.type === 'response.output_item.done') {
            const { item } = event
            // A call cut off by the token limit has half its arguments: drop it.
            if (item.type === 'function_call') {
              if (item.status === 'incomplete') continue
              deadline.started()
              toolCalls.push({ id: item.call_id, name: item.name, args: parseArguments(item.arguments) })
            }
            items.push(item)
          }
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

      if (!text.trim() && !toolCalls.length) {
        log.warn({ responseStatus: end }, 'Model sent no text')
        throw new UpstreamError(502, 'PROVIDER_BAD_RESPONSE', false, "Mate couldn't answer that")
      }
      return { text: text.trim(), toolCalls, ...(toolCalls.length ? { providerState: items } : {}), inputTokens, outputTokens }
    },
  }
}
