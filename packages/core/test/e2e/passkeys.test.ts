/**
 * End-to-end: passkeys in a real browser. Chromium's virtual authenticator (DevTools `WebAuthn`
 * domain) answers the WebAuthn ceremonies, so this registers a passkey on /accounts/security,
 * removes one (after the confirmation), and signs in with one on /accounts/login.
 *
 * Needs Playwright's Chromium (`pnpm exec playwright-core install chromium`). Without it the file
 * is skipped locally and fails on CI, where the workflow installs it.
 */
import { randomBytes } from 'node:crypto'
import { existsSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { setup, url } from '@nuxt/test-utils/e2e'
import { chromium, type Browser, type Page } from 'playwright-core'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createTestClient } from '../../testing'

const available = existsSync(chromium.executablePath())

Object.assign(process.env, {
  NUXT_KNIT_DATA_DIR: 'memory://',
  NUXT_KNIT_AUTO_MIGRATE: 'always',
  NUXT_KNIT_ALLOW_SETUP: 'always',
  NUXT_BETTER_AUTH_SECRET: randomBytes(32).toString('base64'),
  NUXT_BETTER_AUTH_RATE_LIMIT: 'false',
  NUXT_KNIT_STORAGE_DIR: mkdtempSync(join(tmpdir(), 'knit-e2e-uploads-')),
})

await setup({
  rootDir: fileURLToPath(new URL('../../../../apps/web', import.meta.url)),
  server: true,
  browser: false,
})

const USER = { name: 'Pia', email: 'pia@example.com', password: 'passkey-password-1' }

describe.skipIf(!available && !process.env['CI'])('passkeys in the browser', () => {
  let browser: Browser
  let page: Page
  /** WebAuthn needs the relying party's host, `localhost` without a site URL, not 127.0.0.1. */
  const site = (path: string): string => {
    const target = new URL(url(path))
    target.hostname = 'localhost'
    return target.toString()
  }

  beforeAll(async () => {
    const client = createTestClient(url('/'))
    expect((await client.post('/api/auth/sign-up/email', USER)).status).toBe(200)
    browser = await chromium.launch({ headless: true })
    page = await browser.newPage()
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('WebAuthn.enable')
    await cdp.send('WebAuthn.addVirtualAuthenticator', {
      options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
    })
  })
  afterAll(async () => {
    await browser?.close()
  })

  /** Opens a page and waits until it is hydrated: typing into server-rendered inputs before that is lost. */
  async function open(path: string): Promise<void> {
    await page.goto(site(path))
    await page.waitForLoadState('networkidle')
  }

  async function signInWithPassword(): Promise<void> {
    await open('/accounts/login')
    await page.getByLabel('Email').fill(USER.email)
    await page.getByLabel('Password', { exact: true }).fill(USER.password)
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    await page.waitForURL(/\/accounts\/profile/)
  }
  const passkeyRows = (): ReturnType<Page['locator']> => page.locator('[data-testid="passkeys"] li')

  it('adds a passkey on the security page', async () => {
    await signInWithPassword()
    await open('/accounts/security')
    await page.getByLabel('Name').fill('Test laptop')
    await page.getByRole('button', { name: 'Add passkey' }).click()
    await expect.poll(() => passkeyRows().count()).toBe(1)
    await expect.poll(() => passkeyRows().first().textContent()).toContain('Test laptop')
    // The same device again: refused, and the page says why in plain words.
    await page.getByRole('button', { name: 'Add passkey' }).click()
    await expect.poll(() => page.getByText('This device already has a passkey for this account').count()).toBeGreaterThan(0)
    expect(await passkeyRows().count()).toBe(1)
  })

  it('signs in with the passkey, without a password', async () => {
    await page.context().clearCookies()
    await open('/accounts/login')
    await page.getByRole('button', { name: 'Sign in with a passkey' }).click()
    await page.waitForURL(/\/accounts\/profile/)
    const session = await page.evaluate(async () => (await fetch('/api/auth/get-session')).json() as Promise<{ user?: { email: string } } | null>)
    expect(session?.user?.email).toBe(USER.email)
  })
  it('asks before removing a passkey, then removes it', async () => {
    await open('/accounts/security')
    await passkeyRows().first().getByRole('button', { name: 'Remove' }).click()
    // Nothing is removed until the confirmation.
    expect(await passkeyRows().count()).toBe(1)
    await page.locator('[data-testid="passkeys"]').getByRole('button', { name: 'Remove', exact: true }).last().click()
    await expect.poll(() => page.locator('[data-testid="passkeys"]').textContent()).toContain('No passkeys yet')
  })
})
