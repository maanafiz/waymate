import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { UpstreamError } from '../../core/errors.js'
import type { LlmMessage, LlmProvider, ToolDefinition } from '../llmProvider.js'

// What every model adapter must do with tools. Each adapter's test runs this with its vendor's wire format,
// because the architecture rules stop one file from importing two adapters.

/** The vendor's private state in a tool-calling reply. It must come back on the next request. */
export const STATE = 'vendor-private-state'

export interface LlmWire {
  create(fetch: typeof globalThis.fetch, firstTextMs?: number): LlmProvider
  /** A finished stream that answers with text. */
  textAnswer(pieces: string[]): string
  /** A stream that calls one tool and carries `STATE`, split so a test can hold back the end. */
  toolAnswer(call: { id: string; name: string; args: object }): { call: string; end: string }
}

export const tools: ToolDefinition[] = [
  { name: 'search_places', description: 'Find places', parameters: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] } },
]

export const sse = (events: object[]) => events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join('')

/** An event stream of the given pieces, `delayMs` apart. */
export function stream(pieces: string[], delayMs = 0) {
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      for (const [i, piece] of pieces.entries()) {
        if (i && delayMs) await new Promise((ok) => setTimeout(ok, delayMs))
        controller.enqueue(new TextEncoder().encode(piece))
      }
      controller.close()
    },
  })
  return new Response(body, { headers: { 'content-type': 'text/event-stream' } })
}

/** A request that never answers; `aborted` tells whether the adapter gave it up. */
export function silent() {
  const state = { aborted: false }
  const fetch: typeof globalThis.fetch = (_url, init) =>
    new Promise((_resolve, reject) => {
      // A real request keeps Node running while it waits; this timer does the same for the fake.
      const open = setTimeout(() => reject(new Error('never aborted')), 5000)
      init?.signal?.addEventListener('abort', () => {
        state.aborted = true
        clearTimeout(open)
        reject(new DOMException('x', 'AbortError'))
      })
    })
  return { fetch, state }
}

const question: LlmMessage = { role: 'user', content: 'take me to the mall' }
const request = { instructions: 'be brief', messages: [question], tools }
const call = { id: 'call_1', name: 'search_places', args: { text: 'mall' } }

export function llmContract(vendor: string, wire: LlmWire) {
  const answering = () => {
    const { call: head, end } = wire.toolAnswer(call)
    return wire.create(async () => stream([head, end]))
  }
  const fails = (status: number) => (e: unknown) => e instanceof UpstreamError && e.status === status

  describe(`${vendor} tool contract`, () => {
    it('parses a tool call, which needs no text', async () => {
      const reply = await answering().reply(request)
      assert.equal(reply.text, '')
      assert.deepEqual(reply.toolCalls, [call])
      assert.ok(reply.providerState)
    })

    it('sends the tool result and the vendor state back', async () => {
      const first = await answering().reply(request)
      let sent = ''
      const second = await wire
        .create(async (_url, init) => {
          sent = String(init?.body)
          return stream([wire.textAnswer(['Which one?'])])
        })
        .reply({
          ...request,
          messages: [
            question,
            { role: 'assistant', content: first.text, toolCalls: first.toolCalls, providerState: first.providerState },
            { role: 'tool', results: [{ callId: call.id, name: call.name, output: { found: 'Avalon Mall' } }] },
          ],
        })
      assert.equal(second.text, 'Which one?')
      for (const expected of [STATE, 'Avalon Mall', call.id, 'search_places']) assert.ok(sent.includes(expected), expected)
    })

    it('answers with text only, keeping no vendor state', async () => {
      const reply = await wire.create(async () => stream([wire.textAnswer(['Hello'])])).reply(request)
      assert.equal(reply.text, 'Hello')
      assert.deepEqual(reply.toolCalls, [])
      assert.equal(reply.providerState, undefined)
    })

    it('counts a tool call as the first output', async () => {
      const { call: head, end } = wire.toolAnswer(call)
      const reply = await wire.create(async () => stream([head, end], 120), 60).reply(request)
      assert.equal(reply.toolCalls.length, 1)
    })

    it('answers 504 on a slow start', async () => {
      await assert.rejects(wire.create(silent().fetch, 30).reply(request), fails(504))
    })

    it("answers 504 when the caller's time limit runs out", async () => {
      const { fetch, state } = silent()
      await assert.rejects(wire.create(fetch).reply(request, { signal: AbortSignal.timeout(30) }), fails(504))
      assert.equal(state.aborted, true)
    })

    it('stops the model call when cancelled, which is not a timeout', async () => {
      const { fetch, state } = silent()
      const caller = new AbortController()
      setTimeout(() => caller.abort(), 30)
      await assert.rejects(wire.create(fetch).reply(request, { signal: caller.signal }), fails(503))
      assert.equal(state.aborted, true)
    })
  })
}
