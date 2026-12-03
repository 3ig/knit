/**
 * End-to-end: API tokens. A token calls resources and endpoints as its user, can be narrowed and
 * revoked, is refused on the admin, and is never mixed with the cookie session.
 */
import { randomBytes } from 'node:crypto'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { setup, url } from '@nuxt/test-utils/e2e'
import { beforeAll, describe, expect, it } from 'vitest'
import type { ApiTokenCreated, ApiTokenList } from '../../shared/api-tokens'
import type { OpenApiDocument } from '../../server/lib/resources'
import { createTestClient, type TestClient } from '../../testing'

Object.assign(process.env, {
  NUXT_KNIT_DATA_DIR: 'memory://',
  NUXT_KNIT_AUTO_MIGRATE: 'always',
  NUXT_KNIT_ALLOW_SETUP: 'always',
  NUXT_BETTER_AUTH_SECRET: randomBytes(32).toString('base64'),
  NUXT_KNIT_STORAGE_DIR: mkdtempSync(join(tmpdir(), 'knit-e2e-uploads-')),
  NUXT_KNIT_AUTH_API_TOKENS_ENABLED: 'true',
})

await setup({
  rootDir: fileURLToPath(new URL('../../../../apps/web', import.meta.url)),
  server: true,
  browser: false,
})

const ADMIN = { name: 'Ada', email: 'ada@example.com', password: 'correct-horse-battery' }
const EVIL = 'https://evil.example'

describe('API tokens', () => {
  let admin: TestClient
  let full: ApiTokenCreated
  let readOnly: ApiTokenCreated

  beforeAll(async () => {
    admin = createTestClient(url('/'))
    expect((await admin.post('/api/_knit/setup', ADMIN)).status).toBe(201)
    await admin.signIn(ADMIN.email, ADMIN.password)
  })

  it('creates a token, shows it once and lists it without the secret', async () => {
    const created = await admin.post<ApiTokenCreated>('/api/_knit/tokens', { name: 'CI' })
    expect(created.status).toBe(201)
    full = created.data
    expect(full.token).toMatch(/^knit_/)

    const narrowed = await admin.post<ApiTokenCreated>('/api/_knit/tokens', { name: 'Reader', permissions: ['blog.view_post'], expiresInDays: 30 })
    expect(narrowed.status).toBe(201)
    readOnly = narrowed.data
    expect(readOnly.permissions).toEqual(['blog.view_post'])

    const list = await admin.get<ApiTokenList>('/api/_knit/tokens')
    expect(list.data.canCreate).toBe(true)
    expect(list.data.tokens.map(t => t.name).sort()).toEqual(['CI', 'Reader'])
    expect(JSON.stringify(list.data)).not.toContain(full.token)
    expect(list.data.permissions).toContain('blog.add_post')
  })

  it('refuses a permission the user does not hold, and a nameless token', async () => {
    expect((await admin.post('/api/_knit/tokens', { name: 'Odd', permissions: ['blog.fly_post'] })).status).toBe(422)
    expect((await admin.post('/api/_knit/tokens', { name: '' })).status).toBe(422)
  })

  it('calls a resource and an endpoint as its user', async () => {
    const script = createTestClient(url('/'), { token: full.token })
    const post = await script.post<{ id: number }>('/api/r/posts', { title: 'From a script', slug: 'from-a-script', body: 'One two three' })
    expect(post.status).toBe(201)
    const count = await script.post<{ words: number }>('/api/blog/word-count', { postId: post.data.id })
    expect(count.status).toBe(200)
    // Without a token the same calls need a session.
    const anonymous = createTestClient(url('/'))
    expect((await anonymous.post('/api/r/posts', { title: 'Nope', slug: 'nope' })).status).toBe(401)
    expect((await anonymous.post('/api/blog/word-count', { postId: post.data.id })).status).toBe(401)
  })

  it('a narrowed token may only do what it was narrowed to', async () => {
    const reader = createTestClient(url('/'), { token: readOnly.token })
    expect((await reader.get('/api/r/posts')).status).toBe(200)
    expect((await reader.post('/api/r/posts', { title: 'Nope', slug: 'nope' })).status).toBe(403)
  })

  it('is authenticated by the token alone: no CSRF check, and cookies are ignored', async () => {
    // A foreign Origin is fine with a token…
    const script = createTestClient(url('/'), { token: full.token, headers: { origin: EVIL } })
    expect((await script.post('/api/r/posts', { title: 'Cross-origin', slug: 'cross-origin' })).status).toBe(201)
    // …and still blocked for the cookie session.
    const res = await fetch(url('/api/r/posts'), {
      method: 'POST',
      headers: { 'cookie': admin.cookies, 'origin': EVIL, 'content-type': 'application/json' },
      body: JSON.stringify({ title: 'Forged', slug: 'forged' }),
    })
    expect(res.status).toBe(403)
    // A bad token with a good cookie is a 401, not the cookie's user.
    const mixed = await fetch(url('/api/r/posts'), {
      method: 'POST',
      headers: { 'cookie': admin.cookies, 'authorization': 'Bearer knit_wrong', 'content-type': 'application/json' },
      body: JSON.stringify({ title: 'Mixed', slug: 'mixed' }),
    })
    expect(mixed.status).toBe(401)
    // The narrowed token with the superuser's cookie stays narrowed.
    const narrowed = await fetch(url('/api/r/posts'), {
      method: 'POST',
      headers: { 'cookie': admin.cookies, 'authorization': `Bearer ${readOnly.token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ title: 'Mixed', slug: 'mixed' }),
    })
    expect(narrowed.status).toBe(403)
  })

  it('answers 401 for a token that does not exist, even on a public route', async () => {
    const stranger = createTestClient(url('/'), { token: 'knit_does-not-exist' })
    expect((await stranger.get('/api/r/posts')).status).toBe(401)
  })

  it('is refused on the admin and on token management', async () => {
    const script = createTestClient(url('/'), { token: full.token })
    expect((await script.get('/api/_admin')).status).toBe(401)
    expect((await script.get('/api/_knit/tokens')).status).toBe(401)
    expect((await script.post('/api/_knit/tokens', { name: 'More' })).status).toBe(401)
  })

  it('shows in the admin without its hash, and documents the bearer scheme', async () => {
    const rows = await admin.get<{ items: Record<string, unknown>[] }>('/api/_admin/api-tokens')
    expect(rows.status).toBe(200)
    expect(rows.data.items.length).toBeGreaterThanOrEqual(2)
    expect(rows.data.items.every(r => !('hash' in r))).toBe(true)

    const doc = await admin.get<OpenApiDocument>('/api/r/openapi.json')
    expect(JSON.stringify(doc.data.components?.securitySchemes)).toContain('bearerAuth')
  })

  it('stops working when revoked: at once for writes, and for reads', async () => {
    const script = createTestClient(url('/'), { token: full.token })
    expect((await script.get('/api/r/posts')).status).toBe(200) // now in the read cache
    expect((await admin.delete(`/api/_knit/tokens/${full.id}`)).status).toBe(204)
    expect((await script.post('/api/r/posts', { title: 'Late', slug: 'late' })).status).toBe(401)
    expect((await script.get('/api/r/posts')).status).toBe(401)
    expect((await admin.delete(`/api/_knit/tokens/${full.id}`)).status).toBe(404)
    const list = await admin.get<ApiTokenList>('/api/_knit/tokens')
    expect(list.data.tokens.map(t => t.name)).toEqual(['Reader'])
  })
})
