export default defineNuxtConfig({
  extends: ['@knit-framework/core', '../../layers/example-blog', '../../layers/example-dashboard'],
  compatibilityDate: '2026-11-01',
  devtools: { enabled: true },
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
})
