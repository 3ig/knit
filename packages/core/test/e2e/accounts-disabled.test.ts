/**
 * End-to-end: `knit.accounts.enabled: false` closes sign-up even when `allowSignup` is true: the
 * server refuses BetterAuth's email sign-up, and the setup wizard still creates the first admin.
 */
import { randomBytes } from 'node:crypto'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { setup, url } from '@nuxt/test-utils/e2e'
import { describe, expect, it } from 'vitest'
import { createTestClient, testAppConfig } from '../../testing'

Object.assign(process.env, {
  NUXT_KNIT_DATA_DIR: 'memory://',
  NUXT_KNIT_AUTO_MIGRATE: 'always',
  NUXT_KNIT_ALLOW_SETUP: 'always',
  NUXT_BETTER_AUTH_SECRET: randomBytes(32).toString('base64'),
  NUXT_BETTER_AUTH_RATE_LIMIT: 'false',
  NUXT_KNIT_STORAGE_DIR: mkdtempSync(join(tmpdir(), 'knit-e2e-uploads-')),
  NUXT_MAIL_MAILER: 'memory',
})

await setup({
  rootDir: fileURLToPath(new URL('../../../../apps/web', import.meta.url)),
  server: true,
  browser: false,
  // The account pages off, with allowSignup true: sign-up must still be closed.
  nuxtConfig: testAppConfig({ knit: { accounts: { enabled: false, allowSignup: true } } }),
})

const ADMIN = { name: 'Ada', email: 'ada@example.com', password: 'correct-horse-battery' }

describe('account pages off (enabled: false)', () => {
  it('refuses sign-up, creates no user, and still lets the setup wizard create an admin who signs in', async () => {
    const admin = createTestClient(url('/'))
    expect((await admin.post('/api/_knit/setup', ADMIN)).status).toBe(201)

    const visitor = createTestClient(url('/'))
    const res = await visitor.post('/api/auth/sign-up/email', { name: 'Eve', email: 'eve@example.com', password: 'eve-password-123' })
    expect(res.status).toBeGreaterThanOrEqual(400)

    await admin.signIn(ADMIN.email, ADMIN.password)
    const users = await admin.get<{ items: { email: string }[] }>('/api/_admin/users?perPage=100')
    expect(users.status).toBe(200)
    expect(users.data.items.map(u => u.email)).toEqual([ADMIN.email])
  })
})
