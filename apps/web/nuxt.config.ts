import { fileURLToPath } from 'node:url'

export default defineNuxtConfig({
  extends: ['@knit-framework/core', '../../layers/example-blog', '../../layers/example-dashboard'],
  // `pnpm lint` runs from the repository root (eslint.config.mjs there), so core, the CLI and the layers are linted too.
  modules: ['@nuxt/eslint'],
  devtools: { enabled: true },
  compatibilityDate: '2026-11-01',
  // The strictest settings a Knit project might use: core (shipped as TypeScript source and
  // type-checked as part of every project) must compile cleanly under them.
  typescript: {
    tsConfig: {
      compilerOptions: {
        exactOptionalPropertyTypes: true,
        noPropertyAccessFromIndexSignature: true,
        noUncheckedIndexedAccess: true,
        noImplicitOverride: true,
      },
    },
  },
  eslint: { config: { rootDir: fileURLToPath(new URL('../..', import.meta.url)), autoInit: false, stylistic: true } },
})
