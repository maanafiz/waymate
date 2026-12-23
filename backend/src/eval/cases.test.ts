// The eval cases against a fake model: each passes with a right answer and fails with a wrong one, so a green live
// run means something. No real model or Google.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { scriptedLlm } from '../modules/agent/agent.fake.js'
import { CASES } from './cases.js'
import { measures, report } from './report.js'
import { runCase } from './runner.js'

describe('eval cases', () => {
  it('has the 19 cases, numbered in order', () => {
    assert.deepEqual(CASES.map((c) => c.id), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19])
  })

  for (const c of CASES) {
    it(`case ${c.id}, ${c.title}: a right answer passes`, async () => {
      const result = await runCase(c, scriptedLlm(...c.good).llm)
      assert.deepEqual(result.failed, [], result.actual)
    })

    it(`case ${c.id}, ${c.title}: a wrong answer fails`, async () => {
      const result = await runCase(c, scriptedLlm(...c.bad).llm)
      assert.equal(result.error, null)
      assert.equal(result.passed, false, result.actual)
    })
  }

  it('counts a failed turn as a failure, not a pass', async () => {
    const result = await runCase(CASES[8], scriptedLlm({}).llm)
    assert.equal(result.passed, false)
    assert.ok(result.error)
  })

  it('reports the measures, with expected, actual and pass or fail per case', async () => {
    const results = [await runCase(CASES[0], scriptedLlm(...CASES[0].good).llm), await runCase(CASES[1], scriptedLlm(...CASES[1].bad).llm)]
    const values = measures(CASES, results, { input: 1, output: 2 })
    assert.equal(values['Task success (runs that passed)'], '1 of 2 (50%)')
    assert.equal(values['Clarification quality'], '1 of 2 (50%)')
    assert.equal(values['Failure rate (turns ending in an error)'], '0 of 2 (0%)')
    const text = report(CASES.slice(0, 2), [{ model: 'fake', results }], { date: 'today', promptVersion: 'x', runs: 1, price: 'none', prices: {} })
    assert.match(text, /\| 1\. Unclear place .*\| Pass \(1 of 1\) \|/)
    assert.match(text, /\| 2\. Street address, misspelled .*\| Fail \(0 of 1\) \|/)
    assert.match(text, /A case passes only when all 1 of its runs pass/)
    assert.match(text, /none were held out from development/)
    assert.doesNotMatch(text, /Notes on this run/)
  })

  it('marks the adversarial cases in the report, and shows notes only when the run has them', async () => {
    assert.deepEqual(CASES.filter((c) => c.adversarial).map((c) => c.id), [4, 7, 8, 11, 13, 14, 16, 17])
    const results = [await runCase(CASES[6], scriptedLlm(...CASES[6].good).llm)]
    const meta = { date: 'today', promptVersion: 'x', runs: 1, price: 'none', prices: {}, notes: ['Case 7 changed.'] }
    const text = report([CASES[0], CASES[6]], [{ model: 'fake', results }], meta)
    assert.match(text, /\| 7\. Invented place \(The search finds nothing\)\. Adversarial \|/)
    assert.doesNotMatch(text, /\| 1\. Unclear place \(Two malls\)\. Adversarial/)
    assert.match(text, /Notes on this run:\n\n- Case 7 changed\./)
  })
})
