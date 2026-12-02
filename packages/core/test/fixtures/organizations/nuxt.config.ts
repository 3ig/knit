/**
 * Test-only layer for the organizations end-to-end test (test/e2e/organizations.test.ts adds it with
 * `setup({ nuxtConfig: { extends: [...] } })`): an organization-scoped model, its resource, an
 * endpoint acting as the request's actor, and the memory mailer's outbox over HTTP.
 */
// A plain object (no `defineNuxtConfig`): the test typecheck has no Nuxt config types for `knit`.
export default {
  $meta: { name: 'orgfix' },
  knit: { app: 'orgfix' },
}
