import 'dotenv/config'
import { loadConfig } from '../core/config.js'
import { createLogger } from '../core/logger.js'
import { createProviders } from '../deps.js'
import type { LlmProvider, ToolDefinition } from '../providers/llmProvider.js'

// Manual check against the real models: one tool round trip for each vendor whose key is set (two calls, a fraction
// of a cent). The model asks for the tool, gets a made-up result and answers from it.
// Needs GEMINI_API_KEY and/or OPENAI_API_KEY in backend/.env. Run: npm run smoke:llm

const instructions = 'You are a test. Call search_places for any place the user names, then answer in one short sentence.'
const tools: ToolDefinition[] = [
  {
    name: 'search_places',
    description: 'Find real places for typed text.',
    parameters: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'], additionalProperties: false },
  },
]

async function roundTrip(llm: LlmProvider) {
  const question = { role: 'user' as const, content: 'Where is the Avalon Mall?' }
  const first = await llm.reply({ instructions, messages: [question], tools })
  if (!first.toolCalls.length) throw new Error(`The model answered without calling the tool: ${first.text}`)
  console.log(`  asked for: ${first.toolCalls.map((c) => `${c.name} ${JSON.stringify(c.args)}`).join(', ')}`)

  const results = first.toolCalls.map((c) => ({
    callId: c.id,
    name: c.name,
    output: { places: [{ name: 'Avalon Mall', address: "48 Kenmount Rd, St. John's" }] },
  }))
  const asked = { role: 'assistant' as const, content: first.text, toolCalls: first.toolCalls, providerState: first.providerState }
  const second = await llm.reply({ instructions, messages: [question, asked, { role: 'tool', results }], tools })
  console.log(`  answered: ${second.text || '(another tool call)'}`)
  console.log(`  tokens: ${first.inputTokens + second.inputTokens} in, ${first.outputTokens + second.outputTokens} out`)
}

let tried = 0
let failed = 0
for (const vendor of ['gemini', 'openai'] as const) {
  const config = loadConfig({ DATABASE_URL: 'postgres://unused/smoke', GOOGLE_MAPS_API_KEY: 'unused', ...process.env, AI_PROVIDER: vendor })
  const { llmProvider } = createProviders(config, createLogger())
  if (!llmProvider) {
    console.log(`${vendor}: skipped, no key`)
    continue
  }
  tried++
  console.log(`${vendor}: ${llmProvider.model}`)
  try {
    await roundTrip(llmProvider)
  } catch (err) {
    failed++
    console.log(`  FAILED: ${(err as Error).message}`)
  }
}
process.exit(tried > 0 && failed === 0 ? 0 : 1)
