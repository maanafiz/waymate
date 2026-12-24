// The live evaluation: the 19 cases against real models, several runs each, written to docs/evaluation/.
// Calls a paid model, so it is never part of npm test. Needs GEMINI_API_KEY and OPENAI_API_KEY in backend/.env (never printed or saved).
//
//   npm run eval                 all cases, 5 runs each, on gemini-3.5-flash-lite and gpt-6-luna
//   npm run eval -- --fake       no model calls and nothing written: checks the wiring
//   EVAL_PAUSE_MS  the wait between runs, 5000 by default, so a rate limit is less likely to count against the model
//   EVAL_MODELS, EVAL_RUNS, EVAL_CASES (e.g. "1,2")  narrow a run; a narrowed run is not written over the full report
import 'dotenv/config'
import { mkdirSync, writeFileSync } from 'node:fs'
import { pino } from 'pino'
import { loadConfig } from '../core/config.js'
import { createProviders } from '../deps.js'
import { scriptedLlm } from '../modules/agent/agent.fake.js'
import { PROMPT_VERSION } from '../modules/agent/agent.prompts.js'
import type { LlmProvider } from '../providers/llmProvider.js'
import { CASES, type EvalCase } from './cases.js'
import { measures, report, type ModelResults, type Price, type ReportMeta } from './report.js'
import { runCase, type RunResult } from './runner.js'

/** US dollars per million tokens, standard paid tier, looked up 2026-12-22. */
const PRICES: Record<string, Price> = {
  'gemini-3.1-flash-lite': { input: 0.25, output: 1.5 },
  'gemini-3.5-flash-lite': { input: 0.3, output: 2.5 },
  'gpt-6-luna': { input: 0.1, output: 0.5 },
}
/** Where each price came from. The report lists only the models in the run. */
const PRICE_SOURCES: Record<string, string> = {
  'gemini-3.1-flash-lite': '3.1 Flash-Lite $0.25 in, $1.50 out (ai.google.dev/gemini-api/docs/pricing)',
  'gemini-3.5-flash-lite': '3.5 Flash-Lite $0.30 in, $2.50 out (third-party price lists, not confirmed on the Google page)',
  'gpt-6-luna': 'GPT-6 Luna $0.10 in, $0.50 out (developers.openai.com/api/docs/pricing)',
}
const priceNote = (models: string[]) =>
  `standard paid tier per million tokens, looked up 2026-12-22: ${models.map((m) => PRICE_SOURCES[m] ?? `${m} no price set`).join('; ')}.`

const fake = process.argv.includes('--fake')
const list = (value: string | undefined) => value?.split(',').map((v) => v.trim()).filter(Boolean)
const runs = fake ? 1 : Number(process.env.EVAL_RUNS ?? 5)
if (!Number.isInteger(runs) || runs < 1) throw new Error('EVAL_RUNS must be a whole number, 1 or more')
const models = fake ? ['fake'] : (list(process.env.EVAL_MODELS) ?? ['gemini-3.5-flash-lite', 'gpt-6-luna'])
const only = list(process.env.EVAL_CASES)?.map(Number)
const cases = only ? CASES.filter((c) => only.includes(c.id)) : CASES
if (!cases.length) throw new Error('EVAL_CASES matches no case')

const pause = Number(process.env.EVAL_PAUSE_MS ?? 5000)
if (!Number.isFinite(pause) || pause < 0) throw new Error('EVAL_PAUSE_MS must be 0 or more')

// The model adapter warns with the HTTP status and error name only, never the provider's message.
let warnings: { status?: number; error?: string; timedOut?: boolean; finishReason?: string }[] = []
const log = pino({ level: 'warn' }, { write: (line: string) => void warnings.push(JSON.parse(line)) })
const detailOf = () => {
  const last = warnings.at(-1)
  if (!last) return undefined
  if (last.finishReason) return `no text, finish reason ${last.finishReason}`
  return last.timedOut ? 'timed out' : `status ${last.status ?? 'none (network)'} ${last.error ?? ''}`.trim()
}

function modelFor(model: string): (c: EvalCase) => LlmProvider {
  if (fake) return (c) => scriptedLlm(...c.good).llm
  const config = loadConfig({
    DATABASE_URL: 'postgres://unused/eval',
    GOOGLE_MAPS_API_KEY: 'unused',
    ...process.env,
    ...(model.startsWith('gemini') ? { AI_PROVIDER: 'gemini', GEMINI_MODEL: model } : { AI_PROVIDER: 'openai', OPENAI_MODEL: model }),
  })
  const { llmProvider } = createProviders(config, log)
  if (!llmProvider) throw new Error(`${config.AI_PROVIDER.toUpperCase()}_API_KEY is not set (backend/.env, or point DOTENV_CONFIG_PATH at it)`)
  return () => llmProvider
}

const all: ModelResults[] = []
// Built before the first run, so a missing key stops here and not after the other model has been paid for.
const ready = models.map((model) => ({ model, llmFor: modelFor(model) }))
for (const { model, llmFor } of ready) {
  const results: RunResult[] = []
  console.log(`\n${model}`)
  for (const c of cases) {
    for (let run = 1; run <= runs; run++) {
      warnings = []
      const result = await runCase(c, llmFor(c))
      if (result.error) result.errorDetail = detailOf()
      results.push(result)
      console.log(`  case ${c.id} run ${run}: ${result.passed ? 'pass' : `FAIL (${result.failed.join(', ')})`}${result.errorDetail ? ` [${result.errorDetail}]` : ''} ${result.ms} ms`)
      if (!fake) await new Promise((resolve) => setTimeout(resolve, pause))
    }
  }
  all.push({ model, results })
  console.log(measures(cases, results, PRICES[model]))
}

if (fake) process.exit(0)
if (all.every(({ results }) => results.every((r) => r.error))) {
  console.error('\nEvery run ended in an error, so no report was written. Check the key and the model names.')
  process.exit(1)
}
const full = !only && !process.env.EVAL_MODELS && !process.env.EVAL_RUNS
const folder = new URL('../../../docs/evaluation/', import.meta.url)
mkdirSync(folder, { recursive: true })
const name = full ? 'results' : 'partial'
const ran = all.map(({ model }) => model)
const meta: ReportMeta = {
  date: new Date().toISOString().slice(0, 10),
  promptVersion: PROMPT_VERSION,
  runs,
  price: priceNote(ran),
  prices: Object.fromEntries(ran.filter((m) => PRICES[m]).map((m) => [m, PRICES[m]])),
}
writeFileSync(new URL(`${name}.md`, folder), report(cases, all, meta))
writeFileSync(new URL(`${name}.json`, folder), `${JSON.stringify({ ...meta, models: all }, null, 2)}\n`)
console.log(`\nWritten: docs/evaluation/${name}.md and ${name}.json`)
