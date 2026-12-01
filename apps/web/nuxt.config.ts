export default defineNuxtConfig({
  extends: ['@knit-framework/core', '../../layers/example-blog', '../../layers/example-dashboard'],
  compatibilityDate: '2026-11-01',
  devtools: { enabled: true },
})
