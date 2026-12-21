import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

// Regenerates docs/backend-dependency-graph.md from the real imports: our own code only,
// no tests, fakes or scripts, grouped by module and provider. Run with `npm run arch:graph`.
const OUT = join('..', 'docs', 'backend-dependency-graph.md')
const depcruise = join('node_modules', 'dependency-cruiser', 'bin', 'dependency-cruiser.mjs')

const mermaid = execFileSync(
  process.execPath,
  [
    depcruise,
    'src',
    '--config', '.dependency-cruiser.cjs',
    '--output-type', 'mermaid',
    '--include-only', '^src',
    '--exclude', '\\.(test|fake)\\.ts$|^src/scripts',
    '--collapse', '^src/(modules|providers)/[^/]+|^src/[^/]+',
  ],
  { encoding: 'utf8' },
).trim()

writeFileSync(
  OUT,
  `# Backend dependency graph

Generated from the real imports by \`npm run arch:graph\` (in \`backend/\`). Do not edit by hand.
An arrow means "imports". The rules behind it are checked by \`npm run arch\`.

\`\`\`mermaid
${mermaid}
\`\`\`
`,
)
console.log(`Wrote ${OUT}`)
