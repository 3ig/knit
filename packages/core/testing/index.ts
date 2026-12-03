/**
 * `@knit-framework/core/testing` — test helpers for Knit projects.
 * - `createTestDatabase`: fresh in-memory PGlite with migrations applied.
 * - `defineFactory`: typed model factories.
 * - `createTestClient`: HTTP client with cookie jar and `signIn()` (two-factor too).
 * - `totpCode`: the current authenticator code for a two-factor secret.
 */
export { createTestDatabase, type CreateTestDatabaseOptions, type TestDatabase } from './database'
export { defineFactory, type Factory } from './factory'
export { createTestClient, totpCode, type TestClient, type TestClientOptions, type TestResponse, type TestSignInOptions } from './client'
