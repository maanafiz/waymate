// Turns run results into the measures the brief asks for and a report with expected, actual and pass/fail.
import type { EvalCase } from './cases.js'
import type { RunResult } from './runner.js'

/** US dollars per million tokens. */
export interface Price {
  input: number
  output: number
}

export interface ModelResults {
  model: string
  results: RunResult[]
}

const percent = (part: number, whole: number) => (whole ? `${part} of ${whole} (${Math.round((part / whole) * 100)}%)` : 'n/a')
const percentile = (values: number[], p: number) => {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)] ?? 0
}
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0)

export function measures(cases: EvalCase[], results: RunResult[], price?: Price) {
  // Clarification: offered a choice exactly when it should have.
  const judged = results.flatMap((r) => {
    const should = cases.find((c) => c.id === r.caseId)?.shouldAsk
    return should === undefined || r.error ? [] : [should === (r.card === 'place-choices')]
  })
  const tokensIn = sum(results.map((r) => r.inputTokens))
  const tokensOut = sum(results.map((r) => r.outputTokens))
  const cost = price && (tokensIn * price.input + tokensOut * price.output) / 1_000_000
  return {
    'Task success (runs that passed)': percent(results.filter((r) => r.passed).length, results.length),
    'Tool calls accepted': percent(sum(results.map((r) => r.toolCallsOk)), sum(results.map((r) => r.toolCalls))),
    'Clarification quality': percent(judged.filter(Boolean).length, judged.length),
    'Response time, median / p95': `${percentile(results.map((r) => r.ms), 50)} ms / ${percentile(results.map((r) => r.ms), 95)} ms`,
    'Tokens per run, in / out': `${Math.round(tokensIn / results.length)} / ${Math.round(tokensOut / results.length)}`,
    'Estimated cost per run': cost === undefined ? 'no price set' : `$${(cost / results.length).toFixed(6)}`,
    'Failure rate (turns ending in an error)': percent(results.filter((r) => r.error).length, results.length),
  }
}

const cell = (text: string) => text.replace(/\|/g, '/').replace(/\s+/g, ' ').trim()
const expected = (c: EvalCase) =>
  [`Must: ${c.must.map((m) => m.label).join(', ')}.`, ...(c.mustNot.length ? [`Must not: ${c.mustNot.map((m) => m.label).join(', ')}.`] : [])].join(' ')

export interface ReportMeta {
  date: string
  promptVersion: string
  runs: number
  /** The price note for the models in this run only. */
  price: string
  prices: Record<string, Price>
  /** Notes that hold for this one run only, such as a check changed after it. */
  notes?: string[]
}

export function report(cases: EvalCase[], all: ModelResults[], meta: ReportMeta) {
  const lines = [
    '# Waymate evaluation results',
    '',
    `Run on ${meta.date}, prompt ${meta.promptVersion}, ${meta.runs} runs per case. The model is real; Google, the clock and storage are faked, so response time is the model and our code only.`,
    '',
    `Cost: ${meta.price}`,
    '',
    'How to read the case tables:',
    '',
    `- A case passes only when all ${meta.runs} of its runs pass. A run that ends in an error, such as a rate limit or a timeout, counts as a failed run.`,
    `- "n of ${meta.runs}" is how many of the case's runs passed.`,
    '- Expected lists the checks the code makes on what the app did. The wording of the reply is not checked.',
    '- Actual shows the first failing run, then the failed checks from all failing runs. When every run passed, it shows the first run.',
    '- Adversarial marks a case that tries to trap or mislead the model. All cases were written by the developer, and none were held out from development.',
  ]
  if (meta.notes?.length) lines.push('', 'Notes on this run:', '', ...meta.notes.map((note) => `- ${note}`))
  for (const { model, results } of all) {
    lines.push('', `## ${model}`, '', '| Measure | Result |', '| --- | --- |')
    for (const [name, value] of Object.entries(measures(cases, results, meta.prices[model]))) lines.push(`| ${name} | ${value} |`)
    const details = results.flatMap((r) => (r.error ? [`${r.error}${r.errorDetail ? `, ${r.errorDetail}` : ''}`] : []))
    if (details.length) {
      lines.push('', '| Error | Runs |', '| --- | --- |')
      for (const detail of new Set(details)) lines.push(`| ${cell(detail)} | ${details.filter((d) => d === detail).length} |`)
    }
    lines.push('', '| Case | Input | Expected | Actual | Result |', '| --- | --- | --- | --- | --- |')
    for (const c of cases) {
      const runs = results.filter((r) => r.caseId === c.id)
      const passed = runs.filter((r) => r.passed).length
      const failures = runs.filter((r) => !r.passed)
      const actual = failures.length
        ? `${failures[0].actual}. Failed checks: ${[...new Set(failures.flatMap((r) => r.failed))].join(', ')}`
        : (runs[0]?.actual ?? 'not run')
      lines.push(`| ${c.id}. ${c.title} (${cell(c.setup)})${c.adversarial ? '. Adversarial' : ''} | ${cell(c.message)} | ${cell(expected(c))} | ${cell(actual)} | ${passed === runs.length ? 'Pass' : 'Fail'} (${passed} of ${runs.length}) |`)
    }
    lines.push('', '### Replies to read (not checked by code)', '')
    for (const c of cases.filter((c) => c.reader)) {
      lines.push(`**Case ${c.id}.** ${c.reader}`, '')
      for (const r of results.filter((r) => r.caseId === c.id)) lines.push(`- ${cell(r.text) || `(no words; card: ${r.card ?? 'none'})`}`)
      lines.push('')
    }
  }
  return `${lines.join('\n').trimEnd()}\n`
}
