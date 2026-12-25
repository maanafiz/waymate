// Every eval case with a right answer from a fake model: the case can be passed, and the agent's code does its part.
import assert from 'node:assert/strict'
import { it } from 'node:test'
import { scriptedLlm } from '../modules/agent/agent.fake.js'
import { CASES } from './cases.js'
import { runCase } from './runner.js'

for (const c of CASES) {
  it(`case ${c.id}, ${c.title}`, async () => {
    const result = await runCase(c, scriptedLlm(...c.good).llm)
    assert.deepEqual(result.failed, [], result.actual)
  })
}
