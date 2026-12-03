/**
 * End-to-end, against a dev server (`nuxt dev`): the Knit DevTools page and its overview route.
 * A load of the page from this machine sets a cookie with the page's own token; the route answers
 * the dev bridge token header or that cookie on a same-origin request to a local host, and refuses
 * cross-site requests, other host names, the cookie's value used as the bridge token, and requests
 * without credentials.
 * (The production build mounts neither: see admin.test.ts.)
 */
import { randomBytes } from 'node:crypto'
import { request as httpRequest } from 'node:http'
import { fileURLToPath } from 'node:url'
import { $fetch, fetch, setup, url } from '@nuxt/test-utils/e2e'
import { beforeAll, describe, expect, it } from 'vitest'
import { DEV_BRIDGE_ROUTE, DEV_BRIDGE_TOKEN_HEADER } from '../../shared/dev-bridge'
import { DEV_PEER_HEADER, DEVTOOLS_COOKIE, DEVTOOLS_PAGE_PATH, DEVTOOLS_ROUTES, type DevOverview } from '../../shared/devtools'

// The dev bridge token is random per dev server and written next to the data folder, which an
// in-memory database does not have: fix it for this run, the way any runtime setting is set.
const BRIDGE_TOKEN = randomBytes(24).toString('hex')

Object.assign(process.env, {
  NUXT_KNIT_DATA_DIR: 'memory://',
  NUXT_KNIT_DEV_TOKEN: BRIDGE_TOKEN,
  NUXT_KNIT_AUTO_MIGRATE: 'always',
})

await setup({
  rootDir: fileURLToPath(new URL('../../../../apps/web', import.meta.url)),
  server: true,
  browser: false,
  dev: true,
})

/** A request whose `Host` header is set by hand (`fetch` does not allow that). */
function requestAs(host: string, path: string, headers: Record<string, string> = {}): Promise<{ status: number, cookies: string[], body: string }> {
  const target = new URL(url('/'))
  return new Promise((resolve, reject) => {
    const req = httpRequest({ host: target.hostname, port: target.port, path, headers: { ...headers, host } }, (res) => {
      let body = ''
      res.on('data', (chunk: Buffer) => (body += chunk.toString()))
      res.on('end', () => resolve({ status: res.statusCode ?? 0, cookies: res.headers['set-cookie'] ?? [], body }))
    })
    req.on('error', reject)
    req.end()
  })
}

describe('Knit DevTools (dev server)', () => {
  /** The dev bridge token: what `manage` and the MCP server send. */
  const token = BRIDGE_TOKEN
  /** The token in the page's cookie. */
  let cookieToken = ''

  beforeAll(async () => {
    // Loaded the way a browser loads it (typed URL / DevTools frame): the page sets the cookie.
    const res = await fetch(DEVTOOLS_PAGE_PATH, { headers: { 'sec-fetch-site': 'none' } })
    expect(res.status).toBe(200)
    const cookie = res.headers.getSetCookie().find(c => c.startsWith(`${DEVTOOLS_COOKIE}=`)) ?? ''
    expect(cookie).toMatch(/HttpOnly/i)
    expect(cookie).toMatch(/SameSite=Strict/i)
    cookieToken = decodeURIComponent(cookie.split(';')[0]!.slice(DEVTOOLS_COOKIE.length + 1))
    expect(cookieToken).toMatch(/^[0-9a-f]{48}$/)
    expect(await res.text()).not.toContain('NUXT_KNIT_DEV_ALLOWED_HOSTS')
  })

  it('puts its own token in the cookie, never the dev bridge token', async () => {
    expect(cookieToken).not.toBe(token)
    // A client without Sec-Fetch-Site (curl, a script) gets the cookie too, and it opens nothing
    // as a header: not the DevTools routes, not the bridge's migrations and recent-activity routes.
    const res = await fetch(DEVTOOLS_PAGE_PATH)
    const cookie = res.headers.getSetCookie().find(c => c.startsWith(`${DEVTOOLS_COOKIE}=`)) ?? ''
    const fromCurl = decodeURIComponent(cookie.split(';')[0]!.slice(DEVTOOLS_COOKIE.length + 1))
    expect(fromCurl).toBe(cookieToken)
    for (const path of [DEVTOOLS_ROUTES.overview, DEV_BRIDGE_ROUTE, '/api/_knit/dev/errors']) {
      expect((await fetch(path, { headers: { [DEV_BRIDGE_TOKEN_HEADER]: fromCurl } })).status, path).toBe(403)
    }
    const migrate = await fetch(DEVTOOLS_ROUTES.migrate, { method: 'POST', headers: { [DEV_BRIDGE_TOKEN_HEADER]: fromCurl } })
    expect(migrate.status).toBe(403)
    // The bridge token is not a cookie either.
    expect((await fetch(DEVTOOLS_ROUTES.overview, { headers: { 'cookie': `${DEVTOOLS_COOKIE}=${token}`, 'sec-fetch-site': 'same-origin' } })).status).toBe(403)
  })

  it('does not hand the cookie to a load under another host name, and explains the setting', async () => {
    // A LAN address in Host: what a phone on the network (or a rebinding page) would send.
    const res = await requestAs('192.168.1.20:3000', DEVTOOLS_PAGE_PATH, { 'sec-fetch-site': 'none' })
    expect(res.cookies.some(c => c.startsWith(`${DEVTOOLS_COOKIE}=`))).toBe(false)
    expect(res.status).toBe(200)
    expect(res.body).toContain('The Knit tab is not available here')
    expect(res.body).toContain('NUXT_KNIT_DEV_ALLOWED_HOSTS')
    const named = await requestAs('attacker.example', DEVTOOLS_PAGE_PATH, { 'sec-fetch-site': 'none' })
    expect(named.cookies.some(c => c.startsWith(`${DEVTOOLS_COOKIE}=`))).toBe(false)
  })

  it('refuses the cookie on a request addressed to another host name (DNS rebinding)', async () => {
    const headers = { 'cookie': `${DEVTOOLS_COOKIE}=${cookieToken}`, 'sec-fetch-site': 'same-origin' }
    expect((await requestAs('localhost:3000', DEVTOOLS_ROUTES.overview, headers)).status).toBe(200)
    expect((await requestAs('192.168.1.20:3000', DEVTOOLS_ROUTES.overview, headers)).status).toBe(403)
    expect((await requestAs('attacker.example', DEVTOOLS_ROUTES.overview, headers)).status).toBe(403)
  })

  it('decides "this machine" by the socket, not by headers the client sends', async () => {
    // From loopback, claiming to be elsewhere changes nothing; the stamp is the dev server's.
    const res = await fetch(DEVTOOLS_PAGE_PATH, { headers: { 'sec-fetch-site': 'none', 'x-forwarded-for': '203.0.113.9', [DEV_PEER_HEADER]: '203.0.113.9' } })
    expect(res.headers.getSetCookie().some(c => c.startsWith(`${DEVTOOLS_COOKIE}=`))).toBe(true)
  })


  it('does not hand the cookie to a cross-site load of the page', async () => {
    const res = await fetch(DEVTOOLS_PAGE_PATH, { headers: { 'sec-fetch-site': 'cross-site' } })
    expect(res.headers.getSetCookie().some(c => c.startsWith(`${DEVTOOLS_COOKIE}=`))).toBe(false)
  })

  it('answers the overview with the dev token header', async () => {
    const overview = await $fetch<DevOverview>(DEVTOOLS_ROUTES.overview, { headers: { [DEV_BRIDGE_TOKEN_HEADER]: token } })
    expect(overview.models.map(m => m.table)).toContain('blog_post')
    expect(overview.models.find(m => m.table === 'blog_post')).toMatchObject({ softDelete: 'deletedAt', history: true, rows: 0, rowsApproximate: false })
    expect(overview.routes.pages.map(p => p.path)).toEqual(expect.arrayContaining(['/blog', DEVTOOLS_PAGE_PATH]))
    expect(overview.routes.api.find(r => r.path === '/api/blog/word-count')).toMatchObject({ method: 'POST', permission: 'authenticated' })
    expect(overview.routes.resources.map(r => r.slug)).toContain('posts')
    expect(overview.tasks.registered.map(t => t.name)).toContain('blog.stats')
    expect(overview.realtime.channels.map(c => c.name)).toContain('comments:post:{id}')
    expect(overview.migrations.pending).toEqual([])
  })

  it('answers the overview with the cookie on a same-origin request', async () => {
    const res = await fetch(DEVTOOLS_ROUTES.overview, { headers: { 'cookie': `${DEVTOOLS_COOKIE}=${cookieToken}`, 'sec-fetch-site': 'same-origin' } })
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
      { 'cookie': `${DEVTOOLS_COOKIE}=${cookieToken}`, 'sec-fetch-site': 'cross-site' },
      { [DEV_BRIDGE_TOKEN_HEADER]: token, 'sec-fetch-site': 'cross-site' },
    ]
    for (const headers of crossSite) {
      expect((await fetch(DEVTOOLS_ROUTES.overview, { headers })).status).toBe(403)
    }
    const post = await fetch(DEVTOOLS_ROUTES.migrate, { method: 'POST', headers: { 'cookie': `${DEVTOOLS_COOKIE}=${cookieToken}`, 'sec-fetch-site': 'cross-site' } })
    expect(post.status).toBe(403)
  })

  it('refuses requests without credentials or with a wrong token', async () => {
    expect((await fetch(DEVTOOLS_ROUTES.overview)).status).toBe(403)
    expect((await fetch(DEVTOOLS_ROUTES.overview, { headers: { 'sec-fetch-site': 'same-origin' } })).status).toBe(403)
    expect((await fetch(DEVTOOLS_ROUTES.overview, { headers: { [DEV_BRIDGE_TOKEN_HEADER]: 'f'.repeat(48) } })).status).toBe(403)
    // The cookie alone, from a client that sends no Sec-Fetch-Site, is not enough.
    expect((await fetch(DEVTOOLS_ROUTES.overview, { headers: { cookie: `${DEVTOOLS_COOKIE}=${cookieToken}` } })).status).toBe(403)
  })
})
