/**
 * Smoke test: builds the app, boots the production server on an in-memory database and checks
 * that it answers. Run with `pnpm test` (or `pnpm manage test --e2e`).
 * More: `createTestClient` from `@knit-framework/core/testing` signs in and keeps cookies.
 */
import { randomBytes } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { setup, url } from '@nuxt/test-utils/e2e'
import { describe, expect, it } from 'vitest'

Object.assign(process.env, {
  NUXT_KNIT_DATA_DIR: 'memory://',
  NUXT_KNIT_AUTO_MIGRATE: 'always',
  NUXT_BETTER_AUTH_SECRET: randomBytes(32).toString('base64'),
})

await setup({
  rootDir: fileURLToPath(new URL('../..', import.meta.url)),
  server: true,
  browser: false,
})

describe('smoke', () => {
  it('answers the health check', async () => {
    const response = await fetch(url('/api/_knit/health'))
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({ ok: true })
  })

  it('renders the admin sign-in page', async () => {
    const response = await fetch(url('/admin/login'))
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toContain('text/html')
    expect(await response.text()).toContain('id="__nuxt"')
  })
})
