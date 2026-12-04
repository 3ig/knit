/**
 * End-to-end: builds apps/web, boots the production server on an in-memory database,
 * and exercises first-run setup, auth and the admin REST API over HTTP.
 */
import { randomBytes } from 'node:crypto'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { setup, url } from '@nuxt/test-utils/e2e'
import { beforeAll, describe, expect, it } from 'vitest'
import { createTestClient, type TestClient } from '../../testing'

Object.assign(process.env, {
  NUXT_KNIT_DATA_DIR: 'memory://',
  NUXT_KNIT_AUTO_MIGRATE: 'always',
  NUXT_KNIT_ALLOW_SETUP: 'always',
  NUXT_BETTER_AUTH_SECRET: randomBytes(32).toString('base64'),
  // Keep uploads out of the app's real .data/uploads.
  NUXT_KNIT_STORAGE_DIR: mkdtempSync(join(tmpdir(), 'knit-e2e-uploads-')),
})

await setup({
  rootDir: fileURLToPath(new URL('../../../../apps/web', import.meta.url)),
  server: true,
  browser: false,
})

const ADMIN = { name: 'Ada', email: 'ada@example.com', password: 'correct-horse-battery' }

describe('first run → admin API', () => {
  // `setup()` boots the server in a beforeAll hook, so clients are created lazily.
  let admin: TestClient
  beforeAll(() => {
    admin = createTestClient(url('/'))
  })

  it('answers the health check without revealing details to anonymous visitors', async () => {
    const res = await admin.get<{ ok: boolean, layers?: string[] }>('/api/_knit/health')
    expect(res.status).toBe(200)
    expect(res.data).toEqual({ ok: true })
  })

  it('mounts no dev-only route in production (DevTools page, overview, dev bridge)', async () => {
    // A client of its own: the 404 page would set the locale cookie the language test relies on.
    const visitor = createTestClient(url('/'))
    for (const path of ['/__knit/devtools', '/api/_knit/dev/overview', '/api/_knit/dev/run-task', '/api/_knit/dev/migrate', '/api/_knit/dev/migrations', '/api/_knit/dev/errors']) {
      const res = await visitor.get(path)
      expect(res.status, path).toBe(404)
      expect(res.headers.get('set-cookie') ?? '', path).not.toContain('knit_devtools')
    }
  })

  it('locks the admin API before sign-in', async () => {
    expect((await admin.get('/api/_admin')).status).toBe(401)
  })

  it('creates the first admin through the setup wizard exactly once', async () => {
    expect((await admin.get<{ state: string }>('/api/_knit/setup')).data.state).toBe('needs-admin')
    expect((await admin.post('/api/_knit/setup', ADMIN)).status).toBe(201)
    expect((await admin.get<{ state: string }>('/api/_knit/setup')).data.state).toBe('ready')
    expect((await admin.post('/api/_knit/setup', { ...ADMIN, email: 'eve@example.com' })).status).toBe(403)
  })

  it('lists registered models after sign-in', async () => {
    await admin.signIn(ADMIN.email, ADMIN.password)
    // Staff see the health details: migrations applied, every layer discovered.
    const health = await admin.get<{ ok: boolean, layers: string[], tables: string[] }>('/api/_knit/health')
    expect(health.data.layers).toEqual(expect.arrayContaining(['core', 'example-blog']))
    expect(health.data.tables).toContain('blog_post')
    const res = await admin.get<{ groups: { name: string, models: { slug: string }[] }[] }>('/api/_admin')
    expect(res.status).toBe(200)
    const slugs = res.data.groups.flatMap(g => g.models.map(m => m.slug))
    expect(slugs).toEqual(expect.arrayContaining(['users', 'blog_category', 'blog_post']))
  })

  it('creates, validates, searches, updates and deletes rows', async () => {
    const created = await admin.post<{ id: number }>('/api/_admin/blog_category', { name: 'News', slug: 'news' })
    expect(created.status).toBe(201)

    const duplicate = await admin.post<{ data: { issues: { path: string }[] } }>('/api/_admin/blog_category', { name: 'Again', slug: 'news' })
    expect(duplicate.status).toBe(422)
    expect(duplicate.data.data.issues[0]?.path).toBe('slug')

    const invalid = await admin.post<{ data: { issues: { path: string }[] } }>('/api/_admin/blog_category', { slug: 5 })
    expect(invalid.status).toBe(422)
    expect(invalid.data.data.issues.map(i => i.path)).toEqual(expect.arrayContaining(['name', 'slug']))

    const post = await admin.post<{ id: number, createdAt: string }>('/api/_admin/blog_post', {
      title: 'Hello',
      slug: 'hello',
      categoryId: created.data.id,
      createdAt: '1999-01-01T00:00:00.000Z', // read-only: ignored
    })
    expect(post.status).toBe(201)
    expect(post.data.createdAt.startsWith('1999')).toBe(false)

    const list = await admin.get<{ total: number, labels: Record<string, Record<string, string>> }>('/api/_admin/blog_post?q=hel')
    expect(list.data.total).toBe(1)
    expect(list.data.labels.categoryId?.[String(created.data.id)]).toBe('News')

    const patched = await admin.patch<{ title: string }>(`/api/_admin/blog_post/${post.data.id}`, { title: 'Hello world' })
    expect(patched.data.title).toBe('Hello world')

    const fk = await admin.patch<{ data: { issues: { path: string }[] } }>(`/api/_admin/blog_post/${post.data.id}`, { categoryId: 424242 })
    expect(fk.status).toBe(422)
    expect(fk.data.data.issues[0]?.path).toBe('categoryId')

    expect((await admin.delete(`/api/_admin/blog_post/${post.data.id}`)).status).toBe(200)
    expect((await admin.get(`/api/_admin/blog_post/${post.data.id}`)).status).toBe(404)
  })

  it('runs model validators, clean() and signals for admin writes (useModel)', async () => {
    const badSlug = await admin.post<{ data: { issues: { path: string }[] } }>('/api/_admin/blog_category', { name: 'Bad', slug: 'Not A Slug' })
    expect(badSlug.status).toBe(422)
    expect(badSlug.data.data.issues[0]?.path).toBe('slug')

    const noBody = await admin.post<{ data: { issues: { path: string, message: string }[] } }>('/api/_admin/blog_post', { title: 'Draft one', slug: 'draft-one', published: true })
    expect(noBody.status).toBe(422)
    expect(noBody.data.data.issues).toEqual([{ path: 'body', message: 'A published post needs a body.' }])

    const ok = await admin.post<{ id: number, title: string, publishedAt: string | null }>('/api/_admin/blog_post', {
      title: '   Trimmed by a signal   ',
      slug: 'signals',
      body: 'Hello',
      published: true,
    })
    expect(ok.status).toBe(201)
    expect(ok.data.title).toBe('Trimmed by a signal') // preSave signal
    expect(ok.data.publishedAt).not.toBeNull() // clean() stamps the publication date

    const short = await admin.patch<{ data: { issues: { path: string }[] } }>(`/api/_admin/blog_post/${ok.data.id}`, { title: 'x' })
    expect(short.status).toBe(422)
    expect(short.data.data.issues[0]?.path).toBe('title')
  })

  it('records admin history for every write', async () => {
    const log = await admin.get<{ items: { actionFlag: string, objectRepr: string }[] }>('/api/_admin/log-entries?perPage=100')
    expect(log.status).toBe(200)
    const flags = new Set(log.data.items.map(i => i.actionFlag))
    expect([...flags]).toEqual(expect.arrayContaining(['add', 'change', 'delete']))
  })

  it('uploads a file and stores it on a fileColumn through the admin', async () => {
    const form = new FormData()
    form.append('file', new Blob(['%PNG-fake'], { type: 'image/png' }), 'cover.png')
    const upload = await fetch(url('/api/_knit/files'), {
      method: 'POST',
      headers: { cookie: admin.cookies, origin: new URL(url('/')).origin },
      body: form,
    })
    expect(upload.status).toBe(201)
    const { files } = await upload.json() as { files: { key: string, name: string, type: string }[] }
    expect(files[0]).toMatchObject({ name: 'cover.png', type: 'image/png' })

    const post = await admin.post<{ id: number, cover: { key: string } | null }>('/api/_admin/blog_post', { title: 'With cover', slug: 'with-cover', cover: files[0] })
    expect(post.status).toBe(201)
    expect(post.data.cover?.key).toBe(files[0]!.key)

    const served = await fetch(url(`/api/_knit/files/${files[0]!.key}`))
    expect(served.status).toBe(200)
    expect(await served.text()).toBe('%PNG-fake')
  })

  it('respects per-model permissions', async () => {
    expect((await admin.post('/api/_admin/users', { email: 'x@example.com' })).status).toBe(403)
  })

  it('forbids non-admin users', async () => {
    const regular = createTestClient(url('/'))
    const signup = await regular.post('/api/auth/sign-up/email', { name: 'Reg', email: 'reg@example.com', password: 'regular-password-1' })
    expect(signup.status).toBe(200)
    expect((await regular.get('/api/_admin')).status).toBe(403)
  })

  it('limits staff to the permissions of their groups', async () => {
    const staff = createTestClient(url('/'))
    expect((await staff.post('/api/auth/sign-up/email', { name: 'Ed', email: 'editor@example.com', password: 'editor-password-1' })).status).toBe(200)

    const [found] = (await admin.get<{ id: string }[]>('/api/_knit/auth/users?q=editor@example.com')).data
    const perms = (await admin.get<{ id: number, perm: string }[]>('/api/_knit/auth/permissions')).data
    const ids = perms.filter(p => ['blog.view_post', 'blog.change_post'].includes(p.perm)).map(p => p.id)
    expect(ids).toHaveLength(2)

    const group = await admin.post<{ id: number }>('/api/_knit/auth/groups', { name: 'Editors' })
    expect((await admin.put(`/api/_knit/auth/groups/${group.data.id}`, { permissionIds: ids })).status).toBe(200)
    expect((await admin.put(`/api/_knit/auth/users/${found!.id}`, { staff: true, groupIds: [group.data.id] })).status).toBe(200)

    await staff.signIn('editor@example.com', 'editor-password-1')
    const index = await staff.get<{ groups: { models: { slug: string, access: Record<string, boolean> }[] }[] }>('/api/_admin')
    expect(index.status).toBe(200)
    const models = index.data.groups.flatMap(g => g.models)
    expect(models.map(m => m.slug)).toEqual(['blog_post'])
    expect(models[0]!.access).toEqual({ view: true, add: false, change: true, delete: false })

    const meta = await staff.get<{ permissions: Record<string, boolean> }>('/api/_admin/blog_post/_meta')
    expect(meta.data.permissions).toEqual({ create: false, update: true, delete: false })
    expect((await staff.get('/api/_admin/blog_post')).status).toBe(200)
    expect((await staff.post('/api/_admin/blog_post', { title: 'Nope', slug: 'nope' })).status).toBe(403)
    expect((await staff.get('/api/_admin/users')).status).toBe(403)
    expect((await staff.get('/api/_admin/blog_category/_meta')).status).toBe(403)

    // A staff edit succeeds and is recorded under the staff user (history used to require a superuser).
    // The example blog's policy lets editors change their own posts: this one is Ed's.
    const hello = (await admin.post<{ id: number }>('/api/_admin/blog_post', { title: 'For staff', slug: 'for-staff', authorId: found!.id })).data
    const edited = await staff.patch<{ title: string }>(`/api/_admin/blog_post/${hello.id}`, { title: 'Hello (edited by staff)' })
    expect(edited.status).toBe(200)
    expect(edited.data.title).toBe('Hello (edited by staff)')
    const history = await staff.get<{ entries: { userLabel: string | null, actionFlag: string }[] }>(`/api/_admin/blog_post/${hello.id}/history`)
    expect(history.data.entries[0]).toMatchObject({ userLabel: 'Ed', actionFlag: 'change' })

    // Recent actions list only the models the staff user may view (no category or user entries).
    const recent = await staff.get<{ entries: { model: string }[] }>('/api/_admin/_log?limit=100')
    expect(recent.status).toBe(200)
    expect(recent.data.entries.length).toBeGreaterThan(0)
    expect(new Set(recent.data.entries.map(e => e.model))).toEqual(new Set(['blog_post']))
  })

  it('rejects cross-site state-changing requests (CSRF guard)', async () => {
    const res = await fetch(url('/api/_admin/blog_category'), {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'origin': 'https://evil.example', 'sec-fetch-site': 'cross-site', 'cookie': admin.cookies },
      body: JSON.stringify({ name: 'Evil', slug: 'evil' }),
    })
    expect(res.status).toBe(403)
  })

  it('sends security headers and a CSP nonce', async () => {
    const res = await fetch(url('/'))
    expect(res.headers.get('x-content-type-options')).toBe('nosniff')
    expect(res.headers.get('x-frame-options')).toBe('DENY')
    const csp = res.headers.get('content-security-policy') ?? ''
    const nonce = /'nonce-([^']+)'/.exec(csp)?.[1]
    expect(nonce).toBeTruthy()
    expect(await res.text()).toContain(`nonce="${nonce}"`)
  })

  it('renders the admin in the language from Accept-Language, and the knit_locale cookie wins', async () => {
    const page = async (path: string, headers: Record<string, string>): Promise<string> => {
      const res = await fetch(url(path), { headers: { cookie: admin.cookies, ...headers } })
      expect(res.status).toBe(200)
      return res.text()
    }

    const german = await page('/admin', { 'accept-language': 'de-DE,de;q=0.9,en;q=0.5' })
    expect(german).toMatch(/<html[^>]* lang="de"/)
    expect(german).toContain('Willkommen zurück') // dashboard heading
    expect(german).toContain('Authentifizierung') // core group label, translated
    expect(german).toContain('Letzte Aktionen')
    expect(german).not.toContain('Recent actions')

    const list = await page('/admin/users', { 'accept-language': 'de' })
    expect(list).toContain('Benutzer durchsuchen') // search placeholder built from the translated model label

    const spanish = await page('/admin', { 'accept-language': 'de', 'cookie': `${admin.cookies}; knit_locale=es` })
    expect(spanish).toMatch(/<html[^>]* lang="es"/)
    expect(spanish).toContain('Acciones recientes')

    const english = await page('/admin/login', { 'accept-language': 'fr' })
    expect(english).toMatch(/<html[^>]* lang="en"/)
    expect(english).toContain('Sign in with an admin account to continue.')
  })

  it('renders SPA layers and opted-out routes in the browser, everything else on the server', async () => {
    const visitor = createTestClient(url('/'))
    // A client-rendered route ships an empty app root: <div id="__nuxt" …></div>.
    const isShell = (html: string) => /<div id="__nuxt"[^>]*>\s*<\/div>/.test(html)

    // Layer level: layers/example-dashboard sets knit: { spa: true }.
    const dashboard = await visitor.get<string>('/dashboard')
    expect(dashboard.status).toBe(200)
    expect(isShell(dashboard.data)).toBe(true)
    expect(dashboard.data).not.toContain('data-testid="post-count"')

    // Route level: /blog/stats calls defineRouteRules({ ssr: false }).
    const stats = await visitor.get<string>('/blog/stats')
    expect(isShell(stats.data)).toBe(true)

    // The rest of the blog is still server-rendered.
    const blog = await visitor.get<string>('/blog')
    expect(isShell(blog.data)).toBe(false)
    expect(blog.data).toContain('feed.xml')
  })

  it('renders /admin signed in while the session read renews its cookies', async () => {
    // Without the signed session cache cookie, the SSR session read sets a fresh one, which
    // `useAuth()` forwards with the page. Several at once, as after a dev server restart.
    const tokenOnly = admin.cookies.split('; ').filter(c => !c.includes('session_data')).join('; ')
    expect(tokenOnly).toContain('session_token')
    const pages = await Promise.all(Array.from({ length: 4 }, () => fetch(url('/admin'), { headers: { cookie: tokenOnly }, redirect: 'manual' })))
    for (const res of pages) {
      expect(res.status).toBe(200)
      expect(res.headers.getSetCookie().filter(c => c.includes('session_data'))).toHaveLength(1)
      expect(await res.text()).toContain('Recent actions')
    }
  })

  it('serves the admin UI behind the login redirect', async () => {
    const anonymous = createTestClient(url('/'))
    const res = await anonymous.get('/admin')
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toContain('/admin/login')
  })
})
