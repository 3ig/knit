/**
 * Test-only layer: the memory mailer's outbox over HTTP (`GET /api/_test/outbox`), for e2e tests
 * that follow an email's link (test/e2e/sign-up.test.ts adds it with `setup({ nuxtConfig })`).
 */
// A plain object (no `defineNuxtConfig`): the test typecheck has no Nuxt config types.
export default {
  $meta: { name: 'outboxfix' },
}
