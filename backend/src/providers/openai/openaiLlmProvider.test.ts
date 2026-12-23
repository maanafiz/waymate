import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { UpstreamError } from '../../core/errors.js'
import { createLogger } from '../../core/logger.js'
import { llmContract, silent, sse, STATE, stream, tools } from '../llm/contract.fake.js'
import { createOpenAiLlmProvider } from './openaiLlmProvider.js'

// No network and no key: a fake fetch stands in for OpenAI.
const provider = (fetch: typeof globalThis.fetch, firstTextMs?: number) =>
  createOpenAiLlmProvider({ apiKey: 'test', model: 'test-model', log: createLogger({ level: 'silent' }), fetch, firstTextMs })

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'retry-after-ms': '1' } })

/** A streamed answer, as OpenAI sends it. `finished: false` cuts it off. */
const answer = (pieces: string[], finished = true) => {
  const events: object[] = pieces.map((delta) => ({ type: 'response.output_text.delta', delta }))
  if (finished) events.push({ type: 'response.completed', response: { status: 'completed', usage: { input_tokens: 12, output_tokens: 3 } } })
  const body = events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join('')
  return new Response(body, { headers: { 'content-type': 'text/event-stream' } })
}

const request = { instructions: 'be brief', messages: [{ role: 'user' as const, content: 'hi' }] }

const fails = (status: number) => (e: unknown) => e instanceof UpstreamError && e.status === status

describe('OpenAI provider', () => {
  it('returns the text and token counts, and asks OpenAI not to store the chat', async () => {
    let sent: Record<string, unknown> = {}
    const reply = await provider(async (_url, init) => {
      sent = JSON.parse(String(init?.body))
      return answer(['  Hel', 'lo  '])
    }).reply(request)
    assert.deepEqual(reply, { text: 'Hello', toolCalls: [], inputTokens: 12, outputTokens: 3 })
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
    await assert.rejects(provider(async () => answer([])).reply(request), fails(502))
  })

  it('answers 504 when the model is too slow', async () => {
    await assert.rejects(provider(silent().fetch, 30).reply(request), fails(504))
  })

  it('does not treat a cut-off stream as an answer', async () => {
    await assert.rejects(provider(async () => answer(['Which '], false)).reply(request), fails(503))
  })
})

const completed = { type: 'response.completed', response: { status: 'completed', usage: { input_tokens: 12, output_tokens: 3 } } }
const reasoning = { type: 'response.output_item.done', item: { id: 'rs_1', type: 'reasoning', summary: [], encrypted_content: STATE } }
const functionCall = (call_id: string, name: string, args: string, status = 'completed') => ({ id: `fc_${call_id}`, type: 'function_call', call_id, name, arguments: args, status })
const called = (item: object) => [
  { type: 'response.output_item.added', item: { ...item, arguments: '' } },
  { type: 'response.output_item.done', item },
]

llmContract('OpenAI', {
  create: provider,
  textAnswer: (pieces) => sse([...pieces.map((delta) => ({ type: 'response.output_text.delta', delta })), completed]),
  toolAnswer: ({ id, name, args }) => ({
    call: sse([reasoning, ...called(functionCall(id, name, JSON.stringify(args)))]),
    end: sse([completed]),
  }),
})

describe('OpenAI tool calls', () => {
  const ask = { instructions: 'be brief', messages: [{ role: 'user' as const, content: 'hi' }], tools }
  const run = (events: object[]) => provider(async () => stream([sse(events)])).reply(ask)

  it('offers function tools, makes the model call one when asked, and asks for the reasoning back, still without storing', async () => {
    let sent: Record<string, unknown> = {}
    await provider(async (_url, init) => {
      sent = JSON.parse(String(init?.body))
      return answer(['ok'])
    }).reply(ask)
    const [{ name, description, parameters }] = tools
    assert.deepEqual(sent.tools, [{ type: 'function', name, description, parameters, strict: false }])
    assert.deepEqual(sent.include, ['reasoning.encrypted_content'])
    assert.equal(sent.store, false)
    assert.ok(!('tool_choice' in sent))

    await provider(async (_url, init) => {
      sent = JSON.parse(String(init?.body))
      return answer(['ok'])
    }).reply({ ...ask, requireTool: true })
    assert.equal(sent.tool_choice, 'required')

    await provider(async (_url, init) => {
      sent = JSON.parse(String(init?.body))
      return answer(['ok'])
    }).reply(request)
    assert.ok(!('tools' in sent) && !('include' in sent))
  })

  it('sends a tool result as function_call_output, after the model’s own items', async () => {
    const first = await run([reasoning, ...called(functionCall('c1', 'search_places', '{}')), completed])
    let sent: { input: { type?: string }[] } = { input: [] }
    await provider(async (_url, init) => {
      sent = JSON.parse(String(init?.body))
      return answer(['ok'])
    }).reply({
      ...ask,
      messages: [
        ...ask.messages,
        { role: 'assistant', content: '', toolCalls: first.toolCalls, providerState: first.providerState },
        { role: 'tool', results: [{ callId: 'c1', name: 'search_places', output: 'down', isError: true }] },
      ],
    })
    assert.deepEqual(
      sent.input.map((i) => i.type ?? 'message'),
      ['message', 'reasoning', 'function_call', 'function_call_output'],
    )
    assert.deepEqual(sent.input.at(-1), { type: 'function_call_output', call_id: 'c1', output: '{"error":"down"}' })
  })

  it('keeps arguments that are not JSON as text, for validation to reject', async () => {
    const reply = await run([...called(functionCall('c1', 'search_places', '{"text":')), completed])
    assert.deepEqual(reply.toolCalls, [{ id: 'c1', name: 'search_places', args: '{"text":' }])
  })

  it('drops a call cut off by the token limit', async () => {
    const cut = { type: 'response.incomplete', response: { status: 'incomplete' } }
    await assert.rejects(run([...called(functionCall('c1', 'search_places', '{"te', 'incomplete')), cut]), fails(502))
  })

  it('answers 503 when the response fails after a call', async () => {
    const failed = { type: 'response.failed', response: { status: 'failed' } }
    await assert.rejects(run([...called(functionCall('c1', 'search_places', '{}')), failed]), fails(503))
  })
})
