import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { UpstreamError } from '../../core/errors.js'
import { createLogger } from '../../core/logger.js'
import { createOpenAiLlmProvider } from './openaiLlmProvider.js'

// No network and no key: a fake fetch stands in for OpenAI.
const provider = (fetch: typeof globalThis.fetch, timeoutMs?: number) =>
  createOpenAiLlmProvider({ apiKey: 'test', model: 'test-model', log: createLogger({ level: 'silent' }), fetch, timeoutMs })

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'retry-after-ms': '1' } })

const answer = (text: string) => ({
  object: 'response',
  status: 'completed',
  output: [{ type: 'message', role: 'assistant', content: [{ type: 'output_text', text, annotations: [] }] }],
  usage: { input_tokens: 12, output_tokens: 3 },
})

const request = { instructions: 'be brief', messages: [{ role: 'user' as const, content: 'hi' }] }

const fails = (status: number) => (e: unknown) => e instanceof UpstreamError && e.status === status

describe('OpenAI provider', () => {
  it('returns the text and token counts, and asks OpenAI not to store the chat', async () => {
    let sent: Record<string, unknown> = {}
    const reply = await provider(async (_url, init) => {
      sent = JSON.parse(String(init?.body))
      return json(answer('  Hello  '))
    }).reply(request)
    assert.deepEqual(reply, { text: 'Hello', inputTokens: 12, outputTokens: 3 })
    assert.equal(sent.store, false)
    assert.equal(sent.model, 'test-model')
    assert.equal(sent.instructions, 'be brief')
  })

  it('retries a server error once, then answers 503', async () => {
    let calls = 0
    await assert.rejects(
      provider(async () => {
        calls++
        return json({ error: { message: 'down' } }, 500)
      }).reply(request),
      fails(503),
    )
    assert.equal(calls, 2)
  })

  it('answers 502 for a rejected request, such as a bad key', async () => {
    await assert.rejects(provider(async () => json({ error: { message: 'bad key' } }, 401)).reply(request), fails(502))
  })

  it('answers 502 when the model sends no text', async () => {
    await assert.rejects(provider(async () => json(answer(''))).reply(request), fails(502))
  })

  it('answers 504 when the model is too slow', async () => {
    const slow: typeof globalThis.fetch = (_url, init) =>
      new Promise((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(new DOMException('x', 'AbortError'))))
    await assert.rejects(provider(slow, 30).reply(request), fails(504))
  })
})
