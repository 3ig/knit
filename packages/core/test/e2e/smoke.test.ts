/**
 * End-to-end smoke test in a real browser: the pages a project gets for free still render and
 * work after a change. Signs in to the admin, opens a list, saves a change form, looks at the
 * trash of a soft-delete model and opens the account pages, and fails on any uncaught error or
 * console error along the way. The HTTP tests cover the rules; this covers "the page is not blank".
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
import { createTestClient, type TestClient } from '../../testing'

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

const ADMIN = { name: 'Smoke Admin', email: 'smoke@example.com', password: `smoke-${randomBytes(9).toString('hex')}` }

describe.skipIf(!available && !process.env['CI'])('smoke test in the browser', () => {
  let browser: Browser
  let page: Page
  let api: TestClient
  let categoryId: number
  /** Uncaught exceptions and console errors of every page opened. */
  const errors: string[] = []

  beforeAll(async () => {
    api = createTestClient(url('/'))
    expect((await api.post('/api/_knit/setup', ADMIN)).status).toBe(201)
    await api.signIn(ADMIN.email, ADMIN.password)
    const category = await api.post<{ id: number }>('/api/_admin/blog_category', { name: 'Smoke news', slug: 'smoke-news' })
    expect(category.status, JSON.stringify(category.data)).toBe(201)
    categoryId = category.data.id
    for (const [title, slug] of [['Kept post', 'kept-post'], ['Trashed post', 'trashed-post']] as const) {
      const post = await api.post<{ id: number }>('/api/_admin/blog_post', { title, slug, body: 'Body.', categoryId })
      expect(post.status, JSON.stringify(post.data)).toBe(201)
      if (slug === 'trashed-post') expect((await api.delete(`/api/_admin/blog_post/${post.data.id}`)).status).toBeLessThan(300)
    }

    browser = await chromium.launch({ headless: true })
    page = await browser.newPage()
    page.on('pageerror', error => errors.push(`${page.url()}: ${error.message}`))
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(`${page.url()}: console: ${message.text()}`)
    })
  })
  afterAll(async () => {
    await browser?.close()
  })

  /** Opens a page and waits until it is hydrated. */
  async function open(path: string): Promise<void> {
    const response = await page.goto(url(path))
    expect(response?.status(), path).toBe(200)
    await page.waitForLoadState('networkidle')
  }

  it('signs in to the admin and shows the dashboard with the registered models', async () => {
    await open('/admin/login')
    await page.getByLabel('Email').fill(ADMIN.email)
    await page.getByLabel('Password', { exact: true }).fill(ADMIN.password)
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    await page.waitForURL(/\/admin\/?$/)
    await page.waitForLoadState('networkidle')
    // Labels come from the models' meta (`verboseNamePlural: 'categories'`).
    await expect.poll(() => page.getByRole('link', { name: 'Categories' }).count()).toBeGreaterThan(0)
    await expect.poll(() => page.getByRole('link', { name: 'Posts' }).count()).toBeGreaterThan(0)
  })

  it('lists a model', async () => {
    await open('/admin/blog_category')
    await expect.poll(() => page.getByText('Smoke news').count()).toBeGreaterThan(0)
  })

  it('opens a change form and saves it', async () => {
    await open(`/admin/blog_category/${categoryId}`)
    const name = page.getByLabel('Name', { exact: true })
    await expect.poll(() => name.inputValue()).toBe('Smoke news')
    await name.fill('Smoke news, edited')
    // The visible "Save" (the navbar has a second one for small screens), not "Save and continue editing".
    await page.locator('button:visible').filter({ hasText: 'Save' }).filter({ hasNotText: /continue|another/ }).first().click()
    await expect.poll(async () => JSON.stringify((await api.get(`/api/_admin/blog_category/${categoryId}`)).data)).toContain('Smoke news, edited')
  })

  it('shows the trash of a soft-delete model, and not its rows in the list', async () => {
    await open('/admin/blog_post')
    await expect.poll(() => page.getByText('Kept post').count()).toBeGreaterThan(0)
    expect(await page.getByText('Trashed post').count()).toBe(0)
    await open('/admin/blog_post?deleted=only')
    await expect.poll(() => page.getByText('Trashed post').count()).toBeGreaterThan(0)
    expect(await page.getByText('Kept post').count()).toBe(0)
  })

  it('renders the account pages', async () => {
    for (const [path, heading] of [['/accounts/profile', ADMIN.name], ['/accounts/security', 'Two-factor'], ['/accounts/password', 'password']] as const) {
      await open(path)
      await expect.poll(() => page.getByText(heading, { exact: false }).count(), { message: path }).toBeGreaterThan(0)
    }
  })

  it('logged no error in the browser on the way', () => {
    expect(errors).toEqual([])
  })
})
