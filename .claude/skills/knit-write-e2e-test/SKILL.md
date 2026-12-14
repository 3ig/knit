---
name: knit-write-e2e-test
description: Write an end-to-end test for a Knit app that boots the real server and calls it over HTTP with createTestClient - first admin, sign-in, sign-up, allowed and denied requests. Use when asked to test an API, a permission, a page response or a whole flow over HTTP in a Knit project.
---

# Write an end-to-end test

1. **Look first.**
   - `knit_routes` (or `pnpm -s manage routes --json`) lists the pages, API routes and resource endpoints to call.
   - `knit_resource` with the slug gives the permission rule of each action: test one allowed and one denied request per rule.
   - Logic without HTTP (a model, a task) belongs in a faster unit test: `pnpm manage generate test <app> <name> --table <export>`.
2. **Create `apps/web/test/e2e/<name>.test.ts`.** Copy the sample from the testing guide, "End-to-end tests". It is self-contained:
   - Set `NUXT_KNIT_DATA_DIR=memory://`, `NUXT_KNIT_AUTO_MIGRATE=always`, `NUXT_KNIT_ALLOW_SETUP=always` and a random `NUXT_BETTER_AUTH_SECRET` before `setup()`.
   - `await setup({ rootDir: fileURLToPath(new URL('../..', import.meta.url)), server: true, browser: false })` from `@nuxt/test-utils/e2e`.
3. **Make the users in `beforeAll`** (the server starts in `setup()`'s own hook):
   - One `createTestClient(url('/'))` from `@knit-framework/core/testing` per user; each keeps its own cookies and sends the CSRF-safe `Origin`.
   - First admin: `POST /api/_knit/setup` with `{ name, email, password }` (201), then `signIn(email, password)`. It is a superuser.
   - Ordinary user: `POST /api/auth/sign-up/email` (200) also signs the client in. It needs sign-up open: if `apps/web/app/app.config.ts` has `allowSignup: false`, pass `nuxtConfig: testAppConfig({ knit: { accounts: { allowSignup: true } } })` (from `@knit-framework/core/testing`) to `setup()`.
4. **Write the cases.** Responses are `{ status, data }` and never throw.
   - Allowed: 200 or 201 and the returned data.
   - Denied: 403 signed in, 401 signed out. Validation errors: 422 with `data.data.issues`.
   - Tests in one file share the server and its data: create what each test needs, or order them.
5. **Your schema changed?** Run `pnpm manage makemigrations --name <slug>` first: the server applies the migration files, not the schema.
6. **Verify.** `pnpm manage test --e2e` passes (it builds the app; the first run is slow), and `pnpm typecheck` passes. Break the rule on purpose once (e.g. allow the denied action) and check the test fails.

Guide: `knit_docs { "topic": "testing" }` (or `docs/testing.md`).
