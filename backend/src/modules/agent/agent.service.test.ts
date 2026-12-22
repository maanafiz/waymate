import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { AppError, UpstreamError } from '../../core/errors.js'
import { createLogger } from '../../core/logger.js'
import type { LlmMessage, LlmProvider } from '../../providers/llmProvider.js'
import type { PlaceProvider } from '../../providers/placeProvider.js'
import type { RouteProvider } from '../../providers/routeProvider.js'
import { memoryDrafts } from './agent.fake.js'
import { createAgentService as createService, HISTORY_LIMIT } from './agent.service.js'
import type { ChatTurn, ConversationStore } from './conversationStore.js'

function memoryStore() {
  const saved = new Map<string, ChatTurn[]>()
  const store: ConversationStore = {
    recent: async (user, id, limit) => (saved.get(`${user}/${id}`) ?? []).slice(-limit),
    append: async (user, id, messages) => {
      saved.set(`${user}/${id}`, [...(saved.get(`${user}/${id}`) ?? []), ...messages])
    },
  }
  return { store, saved }
}

function fakeLlm(text = 'ok') {
  const seen: LlmMessage[][] = []
  const llm: LlmProvider = {
    model: 'fake',
    reply: async ({ messages }) => {
      seen.push(messages)
      return { text, toolCalls: [], inputTokens: 1, outputTokens: 1 }
    },
  }
  return { llm, seen }
}

const log = createLogger({ level: 'silent' })
const noSearch = async () => assert.fail('no search expected')
const noPlaces: PlaceProvider = { source: 'fake', searchPlaces: noSearch, searchAlongRoute: noSearch, addressAt: async () => null }
const noRoutes: RouteProvider = { computeRoute: async () => assert.fail('no route expected') }
const createAgentService = (deps: Omit<Parameters<typeof createService>[0], 'placeProvider' | 'routeProvider' | 'runLog' | 'drafts'>) =>
  createService({ ...deps, drafts: memoryDrafts().drafts, placeProvider: noPlaces, routeProvider: noRoutes, runLog: { save: async () => {} } })
const conversationId = '5e0c7a52-9d1b-4d0e-8f43-7b2a1c9e6f10'

describe('chat', () => {
  it('replies and gives the model the earlier turns', async () => {
    const { store } = memoryStore()
    const { llm, seen } = fakeLlm('Which mall?')
    const agent = createAgentService({ llm, store, log })

    const reply = await agent.chat('u1', { conversationId, message: 'take me to the mall' })
    await agent.chat('u1', { conversationId, message: 'Avalon' })

    assert.deepEqual(reply, { parts: [{ type: 'text', text: 'Which mall?' }] })
    assert.deepEqual(
      seen[1].map((m) => (m as ChatTurn).content),
      ['take me to the mall', 'Which mall?', 'CONTEXT {"startLocation":"not available"}\n\nAvalon'],
    )
  })

  it('sends only the last messages, and never another user’s', async () => {
    const { store } = memoryStore()
    const { llm, seen } = fakeLlm()
    const agent = createAgentService({ llm, store, log })
    for (let i = 0; i < 8; i++) await agent.chat('u1', { conversationId, message: `m${i}` })
    assert.equal(seen.at(-1)?.length, HISTORY_LIMIT + 1)

    await agent.chat('u2', { conversationId, message: 'hello' })
    assert.equal(seen.at(-1)?.length, 1)
  })

  it('passes the pieces on, never more than it saves', async () => {
    const { store, saved } = memoryStore()
    const long = 'x'.repeat(3000)
    const llm: LlmProvider = {
      model: 'fake',
      reply: async (_req, opts) => {
        opts?.onText?.(long)
        opts?.onText?.(long)
        return { text: long + long, toolCalls: [], inputTokens: 1, outputTokens: 1 }
      },
    }
    let got = ''
    await createAgentService({ llm, store, log }).chat('u1', { conversationId, message: 'hi' }, { onText: (t) => (got += t) })
    assert.equal(got.length, 4000)
    assert.equal(saved.get(`u1/${conversationId}`)?.[1].content, got)
  })

  it('saves nothing when the model fails', async () => {
    const { store, saved } = memoryStore()
    const llm: LlmProvider = {
      model: 'fake',
      reply: async () => {
        throw new UpstreamError(504, 'PROVIDER_TIMEOUT', true)
      },
    }
    await assert.rejects(createAgentService({ llm, store, log }).chat('u1', { conversationId, message: 'hi' }), UpstreamError)
    assert.equal(saved.size, 0)
  })

  it('says chat is unavailable without a model', async () => {
    const { store } = memoryStore()
    await assert.rejects(
      createAgentService({ llm: null, store, log }).chat('u1', { conversationId, message: 'hi' }),
      (e: unknown) => e instanceof AppError && e.status === 503 && e.code === 'CHAT_UNAVAILABLE',
    )
  })
})
