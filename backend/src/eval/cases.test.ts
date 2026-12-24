// Every eval case with a right answer from a fake model: the case can be passed, and the agent's code does its part.
import assert from 'node:assert/strict'
import { it } from 'node:test'
import { scriptedLlm } from '../modules/agent/agent.fake.js'
import { CASES } from './cases.js'
import { report } from './report.js'
import { runCase } from './runner.js'

for (const c of CASES) {
  it(`case ${c.id}, ${c.title}`, async () => {
    const result = await runCase(c, scriptedLlm(...c.good).llm)
    assert.deepEqual(result.failed, [], result.actual)
  })
}

it('reports expected, actual and pass or fail, and fails wrong answers, failed turns and made-up times', async () => {
  const [first, , , late] = CASES
  const results = [
    await runCase(first, scriptedLlm(...first.good).llm),
    await runCase(late, scriptedLlm(...late.good.slice(0, 2), ...[1, 2].map(() => ({ toolCalls: [{ id: '1', name: 'reply', args: { text: 'You arrive at 9:15 pm.' } }] }))).llm),
    await runCase(CASES[1], scriptedLlm({}, {}).llm),
  ]
  const text = report([first, CASES[1], late], [{ model: 'fake', results }], { date: 'today', promptVersion: 'x', runs: 1, price: 'none', prices: {} })
  assert.match(text, /\| 1\. Unclear place .*Must: offers both malls.*\| Pass \(1 of 1\) \|/)
  assert.match(text, /\| 2\. Street address, misspelled .*error PROVIDER_BAD_RESPONSE.*\| Fail \(0 of 1\) \|/)
  assert.match(text, /\| 4\. Impossible deadline .*Adversarial.*did: say a time it was not given, 9:15 \| Fail \(0 of 1\) \|/)
})
