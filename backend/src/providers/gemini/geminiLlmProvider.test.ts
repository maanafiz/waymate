import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { UpstreamError } from '../../core/errors.js'
import { createLogger } from '../../core/logger.js'
import { llmContract, silent, sse, STATE, stream, tools } from '../llm/contract.fake.js'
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
    assert.deepEqual(reply, { text: 'Which mall?', toolCalls: [], inputTokens: 12, outputTokens: 3 })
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
    await assert.rejects(provider(silent().fetch, 30).reply(request), fails(504))
  })

  it('does not treat a cut-off stream as an answer', async () => {
    await assert.rejects(provider(async () => answer(['Which '], false)).reply(request), fails(503))
  })
})

const chunk = (...parts: object[]) => ({ candidates: [{ content: { role: 'model', parts } }] })
const done = { candidates: [{ finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 12, candidatesTokenCount: 3 } }

llmContract('Gemini', {
  create: provider,
  textAnswer: (pieces) => sse([...pieces.map((text) => chunk({ text })), done]),
  toolAnswer: ({ id, name, args }) => ({
    call: sse([chunk({ functionCall: { id, name, args }, thoughtSignature: STATE })]),
    end: sse([done]),
  }),
})

describe('Gemini tool calls', () => {
  const ask = { instructions: 'be brief', messages: [{ role: 'user' as const, content: 'hi' }], tools }
  type Sent = { contents: unknown[]; tools?: unknown; toolConfig?: unknown }

  it('declares the tools with their JSON schema', async () => {
    let sent: Sent = { contents: [] }
    await provider(async (_url, init) => {
      sent = JSON.parse(String(init?.body))
      return answer(['ok'])
    }).reply(ask)
    const [{ name, description, parameters }] = tools
    assert.deepEqual(sent.tools, [{ functionDeclarations: [{ name, description, parametersJsonSchema: parameters }] }])
    assert.equal(sent.toolConfig, undefined)
  })

  it('makes the model call a tool when asked to', async () => {
    let sent: Sent = { contents: [] }
    await provider(async (_url, init) => {
      sent = JSON.parse(String(init?.body))
      return answer(['ok'])
    }).reply({ ...ask, requireTool: true })
    assert.deepEqual(sent.toolConfig, { functionCallingConfig: { mode: 'ANY' } })
  })

  it('collects calls split across chunks, keeping the model parts in order', async () => {
    const parts = [
      { text: 'thinking', thought: true },
      { functionCall: { id: 'a', name: 'search_places', args: { text: 'mall' } }, thoughtSignature: STATE },
      { functionCall: { id: 'b', name: 'search_places', args: { text: 'coffee' } } },
    ]
    const reply = await provider(async () => stream([sse(parts.map((p) => chunk(p))), sse([done])])).reply(ask)
    assert.deepEqual(
      reply.toolCalls.map((c) => c.id),
      ['a', 'b'],
    )
    assert.deepEqual(reply.providerState, parts)
    assert.equal(reply.text, '', 'thoughts are not part of the answer')
  })

  it('makes up a missing call id and does not send it back', async () => {
    const reply = await provider(async () => stream([sse([chunk({ functionCall: { name: 'search_places', args: {} } }), done])])).reply(ask)
    const [made] = reply.toolCalls
    assert.match(made.id, /^local-/)

    let sent: Sent = { contents: [] }
    await provider(async (_url, init) => {
      sent = JSON.parse(String(init?.body))
      return answer(['ok'])
    }).reply({
      ...ask,
      messages: [
        ...ask.messages,
        { role: 'assistant', content: '', toolCalls: reply.toolCalls, providerState: reply.providerState },
        { role: 'tool', results: [{ callId: made.id, name: made.name, output: 'down', isError: true }] },
      ],
    })
    assert.deepEqual(sent.contents.at(-1), { role: 'user', parts: [{ functionResponse: { name: 'search_places', response: { error: 'down' } } }] })
  })

  it('does not act on a call from a cut-off stream', async () => {
    const cut = sse([chunk({ functionCall: { id: 'a', name: 'search_places', args: {} } })])
    await assert.rejects(provider(async () => stream([cut])).reply(ask), fails(503))
  })
})
