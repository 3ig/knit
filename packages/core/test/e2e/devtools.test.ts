/**
 * End-to-end, against a dev server (`nuxt dev`): the Knit DevTools page and its overview route.
 * The page sets the token cookie; the route answers the token header or that cookie on a
 * same-origin request, and refuses cross-site requests and requests without credentials.
 * (The production build mounts neither: see admin.test.ts.)
 */
import { fileURLToPath } from 'node:url'
import { $fetch, fetch, setup } from '@nuxt/test-utils/e2e'
import { beforeAll, describe, expect, it } from 'vitest'
import { DEV_BRIDGE_TOKEN_HEADER } from '../../shared/dev-bridge'
import { DEVTOOLS_COOKIE, DEVTOOLS_PAGE_PATH, DEVTOOLS_ROUTES, type DevOverview } from '../../shared/devtools'

Object.assign(process.env, {
  NUXT_KNIT_DATA_DIR: 'memory://',
  NUXT_KNIT_AUTO_MIGRATE: 'always',
})

await setup({
  rootDir: fileURLToPath(new URL('../../../../apps/web', import.meta.url)),
  server: true,
  browser: false,
  dev: true,
})

describe('Knit DevTools (dev server)', () => {
  let token = ''

  beforeAll(async () => {
    // Loaded the way a browser loads it (typed URL / DevTools frame): the page sets the cookie.
    const res = await fetch(DEVTOOLS_PAGE_PATH, { headers: { 'sec-fetch-site': 'none' } })
    expect(res.status).toBe(200)
    const cookie = res.headers.getSetCookie().find(c => c.startsWith(`${DEVTOOLS_COOKIE}=`)) ?? ''
    expect(cookie).toMatch(/HttpOnly/i)
    expect(cookie).toMatch(/SameSite=Strict/i)
    token = decodeURIComponent(cookie.split(';')[0]!.slice(DEVTOOLS_COOKIE.length + 1))
    expect(token).toMatch(/^[0-9a-f]{48}$/)
  })

  it('does not hand the cookie to a cross-site load of the page', async () => {
    const res = await fetch(DEVTOOLS_PAGE_PATH, { headers: { 'sec-fetch-site': 'cross-site' } })
    expect(res.headers.getSetCookie().some(c => c.startsWith(`${DEVTOOLS_COOKIE}=`))).toBe(false)
  })

  it('answers the overview with the dev token header', async () => {
    const overview = await $fetch<DevOverview>(DEVTOOLS_ROUTES.overview, { headers: { [DEV_BRIDGE_TOKEN_HEADER]: token } })
    expect(overview.models.map(m => m.table)).toContain('blog_post')
    expect(overview.models.find(m => m.table === 'blog_post')).toMatchObject({ softDelete: 'deletedAt', history: true, rows: 0 })
    expect(overview.routes.pages.map(p => p.path)).toEqual(expect.arrayContaining(['/blog', DEVTOOLS_PAGE_PATH]))
    expect(overview.routes.api.find(r => r.path === '/api/blog/word-count')).toMatchObject({ method: 'POST', permission: 'authenticated' })
    expect(overview.routes.resources.map(r => r.slug)).toContain('posts')
    expect(overview.tasks.registered.map(t => t.name)).toContain('blog.stats')
    expect(overview.realtime.channels.map(c => c.name)).toContain('comments:post:{id}')
    expect(overview.migrations.pending).toEqual([])
  })

  it('answers the overview with the cookie on a same-origin request', async () => {
    const res = await fetch(DEVTOOLS_ROUTES.overview, { headers: { 'cookie': `${DEVTOOLS_COOKIE}=${token}`, 'sec-fetch-site': 'same-origin' } })
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('no-store')
  })

  it('runs a task through the existing enqueue path', async () => {
    const res = await fetch(DEVTOOLS_ROUTES.runTask, {
      method: 'POST',
      headers: { [DEV_BRIDGE_TOKEN_HEADER]: token, 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'blog.stats' }),
    })
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ name: 'blog.stats', status: 'succeeded', error: null })
    const overview = await $fetch<DevOverview>(DEVTOOLS_ROUTES.overview, { headers: { [DEV_BRIDGE_TOKEN_HEADER]: token } })
    expect(overview.tasks.runs[0]).toMatchObject({ name: 'blog.stats', ok: true })
  })

  it('refuses cross-site requests, even with the cookie or the token', async () => {
    const crossSite: Record<string, string>[] = [
      { 'cookie': `${DEVTOOLS_COOKIE}=${token}`, 'sec-fetch-site': 'cross-site' },
      { [DEV_BRIDGE_TOKEN_HEADER]: token, 'sec-fetch-site': 'cross-site' },
    ]
    for (const headers of crossSite) {
      expect((await fetch(DEVTOOLS_ROUTES.overview, { headers })).status).toBe(403)
    }
    const post = await fetch(DEVTOOLS_ROUTES.migrate, { method: 'POST', headers: { 'cookie': `${DEVTOOLS_COOKIE}=${token}`, 'sec-fetch-site': 'cross-site' } })
    expect(post.status).toBe(403)
  })

  it('refuses requests without credentials or with a wrong token', async () => {
    expect((await fetch(DEVTOOLS_ROUTES.overview)).status).toBe(403)
    expect((await fetch(DEVTOOLS_ROUTES.overview, { headers: { 'sec-fetch-site': 'same-origin' } })).status).toBe(403)
    expect((await fetch(DEVTOOLS_ROUTES.overview, { headers: { [DEV_BRIDGE_TOKEN_HEADER]: 'f'.repeat(48) } })).status).toBe(403)
    // The cookie alone, from a client that sends no Sec-Fetch-Site, is not enough.
    expect((await fetch(DEVTOOLS_ROUTES.overview, { headers: { cookie: `${DEVTOOLS_COOKIE}=${token}` } })).status).toBe(403)
  })
})
