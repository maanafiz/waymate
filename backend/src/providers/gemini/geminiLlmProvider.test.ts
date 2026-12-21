import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { UpstreamError } from '../../core/errors.js'
import { createLogger } from '../../core/logger.js'
import { createGeminiLlmProvider } from './geminiLlmProvider.js'

// No network, no key and no model: a fake fetch stands in for Google.
const provider = (fetch: typeof globalThis.fetch, firstTextMs?: number) =>
  createGeminiLlmProvider({ apiKey: 'test', model: 'test-model', log: createLogger({ level: 'silent' }), fetch, firstTextMs })

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

/** A streamed answer, as Gemini sends it. `finished: false` cuts it off. */
const answer = (pieces: string[], finished = true) => {
  const chunks: object[] = pieces.map((text) => ({ candidates: [{ content: { role: 'model', parts: [{ text }] } }] }))
  if (finished) {
    chunks.push({ candidates: [{ finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 12, candidatesTokenCount: 3 } })
  }
  const body = chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join('')
  return new Response(body, { headers: { 'content-type': 'text/event-stream' } })
}

const request = {
  instructions: 'be brief',
  messages: [
    { role: 'user' as const, content: 'hi' },
    { role: 'assistant' as const, content: 'hello' },
    { role: 'user' as const, content: 'the mall' },
  ],
}

const fails = (status: number) => (e: unknown) => e instanceof UpstreamError && e.status === status

describe('Gemini provider', () => {
  it('returns the text and token counts, and names our replies "model"', async () => {
    let sent: { contents: { role: string }[] } = { contents: [] }
    const reply = await provider(async (_url, init) => {
      sent = JSON.parse(String(init?.body))
      return answer(['  Which ', 'mall?  '])
    }).reply(request)
    assert.deepEqual(reply, { text: 'Which mall?', inputTokens: 12, outputTokens: 3 })
    assert.deepEqual(
      sent.contents.map((c) => c.role),
      ['user', 'model', 'user'],
    )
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
    await assert.rejects(provider(async () => json({ error: { message: 'bad key' } }, 400)).reply(request), fails(502))
  })

  it('answers 502 when the model sends no text', async () => {
    await assert.rejects(provider(async () => answer([])).reply(request), fails(502))
  })

  it('answers 504 when the model is too slow', async () => {
    const slow: typeof globalThis.fetch = (_url, init) =>
      new Promise((_resolve, reject) => {
        // A real request keeps Node running while it waits; this timer does the same for the fake.
        const open = setTimeout(() => reject(new Error('never aborted')), 5000)
        init?.signal?.addEventListener('abort', () => {
          clearTimeout(open)
          reject(new DOMException('x', 'AbortError'))
        })
      })
    await assert.rejects(provider(slow, 30).reply(request), fails(504))
  })

  it('hands over each piece as it arrives', async () => {
    const pieces: string[] = []
    await provider(async () => answer(['Which ', 'mall?'])).reply(request, { onText: (t) => pieces.push(t) })
    assert.deepEqual(pieces, ['Which ', 'mall?'])
  })

  it('does not treat a cut-off stream as an answer', async () => {
    await assert.rejects(provider(async () => answer(['Which '], false)).reply(request), fails(503))
  })
})
