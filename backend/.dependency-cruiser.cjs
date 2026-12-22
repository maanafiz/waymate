// Architecture rules for backend/src. Run with `npm run arch`; any violation fails the check.
// Layers: modules (features) -> providers (interfaces) / core (infrastructure) / shared (shared kernel).
// The composition root (createApp.ts, deps.ts, index.ts, app.ts) and docs/ wire everything, so they are not layers.

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'core-knows-no-features',
      comment: 'core/ is infrastructure: it must not know about features or outside services.',
      severity: 'error',
      from: { path: '^src/core/' },
      to: { path: '^src/(modules|providers)/' },
    },
    {
      name: 'shared-depends-on-nothing',
      comment: 'shared/ is the shared kernel: only other shared files and npm packages.',
      severity: 'error',
      from: { path: '^src/shared/' },
      to: { path: '^src/', pathNot: '^src/shared/' },
    },
    {
      name: 'providers-not-into-features',
      comment: 'Adapters to outside services never reach into a feature.',
      severity: 'error',
      from: { path: '^src/providers/' },
      to: { path: '^src/modules/' },
    },
    {
      name: 'only-composition-touches-google',
      comment: 'Google is reached only through the provider interfaces. deps.ts (the composition root) is the one place that builds the Google adapters.',
      severity: 'error',
      from: { path: '^src/', pathNot: ['^src/providers/google/', '^src/deps[.]ts$'] },
      to: { path: '^src/providers/google/' },
    },
    {
      name: 'only-composition-touches-openai',
      comment: 'OpenAI is reached only through LlmProvider. deps.ts is the one place that builds the adapter.',
      severity: 'error',
      from: { path: '^src/', pathNot: ['^src/providers/openai/', '^src/deps[.]ts$'] },
      to: { path: '^src/providers/openai/|node_modules/openai/' },
    },
    {
      name: 'only-composition-touches-gemini',
      comment: 'Gemini is reached only through LlmProvider. deps.ts is the one place that builds the adapter.',
      severity: 'error',
      from: { path: '^src/', pathNot: ['^src/providers/gemini/', '^src/deps[.]ts$'] },
      to: { path: '^src/providers/gemini/|node_modules/@google/genai/' },
    },
    {
      name: 'llm-support-only-for-llm-adapters',
      comment: 'providers/llm/ is shared support for the model adapters (deadline, contract test). Nothing else uses it.',
      severity: 'error',
      from: { path: '^src/', pathNot: '^src/providers/(gemini|openai|llm)/' },
      to: { path: '^src/providers/llm/' },
    },
    {
      name: 'modules-not-into-other-modules',
      comment: 'A feature never imports another feature. Shared contracts go in shared/.',
      severity: 'error',
      from: { path: '^src/modules/([^/]+)/' },
      to: { path: '^src/modules/', pathNot: '^src/modules/$1/' },
    },
    {
      name: 'no-circular',
      comment: 'No import cycles.',
      severity: 'error',
      from: {},
      to: { circular: true },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.json' },
    // Our ESM imports say ".js" but point at ".ts" files; resolving through tsconfig handles that.
    enhancedResolveOptions: { extensions: ['.ts', '.js'] },
  },
}
