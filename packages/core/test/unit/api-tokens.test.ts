import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { apiToken, authPermission, authUserPermissions, user } from '../../server/database/schema'
import {
  API_TOKEN_PREFIX,
  apiTokenAccess,
  apiTokenCache,
  apiTokenInfo,
  apiTokenRefusedOn,
  bearerApiToken,
  createApiToken,
  hashApiToken,
  listApiTokens,
  resolveApiToken,
  revokeApiToken,
  touchApiToken,
} from '../../server/lib/api-tokens'
import { checkCsrf } from '../../server/lib/security'
import { createTestDatabase, type TestDatabase } from '../../testing'
import { schema } from './fixtures'

let t: TestDatabase<typeof schema>
type Db = Parameters<typeof createApiToken>[0]
const db = (): Db => t.db as unknown as Db

beforeAll(async () => {
  t = await createTestDatabase({ schema })
  await t.db.insert(user).values([
    { id: 'u1', name: 'Ada', email: 'ada@example.com', emailVerified: true },
    { id: 'u2', name: 'Root', email: 'root@example.com', emailVerified: true, role: 'admin' },
    { id: 'u3', name: 'Banned', email: 'banned@example.com', emailVerified: true, banned: true },
  ])
  const perms = await t.db.insert(authPermission).values([
    { app: 'blog', codename: 'view_post', name: 'Can view post' },
    { app: 'blog', codename: 'add_post', name: 'Can add post' },
  ]).returning()
  await t.db.insert(authUserPermissions).values(perms.map(p => ({ userId: 'u1', permissionId: p.id })))
})
afterAll(async () => {
  await t.close()
})

describe('reading the header', () => {
  it('takes a Knit token and leaves everything else alone', () => {
    expect(bearerApiToken('Bearer knit_abc')).toBe('knit_abc')
    expect(bearerApiToken('bearer   knit_abc ')).toBe('knit_abc')
    expect(bearerApiToken('Bearer eyJhbGciOi')).toBeNull()
    expect(bearerApiToken('Basic knit_abc')).toBeNull()
    expect(bearerApiToken(undefined)).toBeNull()
  })
})

describe('creating', () => {
  it('returns the token once and stores only its hash', async () => {
    const { token, row } = await createApiToken(db(), { userId: 'u1', name: ' CI ' })
    expect(token.startsWith(API_TOKEN_PREFIX)).toBe(true)
    expect(token.length).toBeGreaterThanOrEqual(45)
    expect(row).toMatchObject({ name: 'CI', hash: hashApiToken(token), permissions: null, expiresAt: null })
    expect(token.startsWith(row.start)).toBe(true)
    expect(JSON.stringify(row)).not.toContain(token)
    expect(apiTokenInfo(row)).not.toHaveProperty('hash')
  })

  it('checks the name and the expiry', async () => {
    await expect(createApiToken(db(), { userId: 'u1', name: '  ' })).rejects.toMatchObject({ statusCode: 422 })
    await expect(createApiToken(db(), { userId: 'u1', name: 'Old', expiresAt: new Date(Date.now() - 1000) })).rejects.toMatchObject({ statusCode: 422 })
  })

  it('applies the longest lifetime', async () => {
    const day = 86_400_000
    const { row } = await createApiToken(db(), { userId: 'u1', name: 'Capped', maxLifetimeDays: 30 })
    expect(row.expiresAt!.getTime()).toBeGreaterThan(Date.now() + 29 * day)
    expect(row.expiresAt!.getTime()).toBeLessThan(Date.now() + 31 * day)
    await expect(createApiToken(db(), { userId: 'u1', name: 'Too long', expiresAt: new Date(Date.now() + 90 * day), maxLifetimeDays: 30 })).rejects.toMatchObject({ statusCode: 422 })
  })
})

describe('resolving', () => {
  it('gives the user\'s access', async () => {
    const { token } = await createApiToken(db(), { userId: 'u1', name: 'Full' })
    const resolved = await resolveApiToken(db(), token)
    expect(resolved).toMatchObject({ user: { id: 'u1' }, access: { isSuperuser: false, isStaff: false, permissions: ['blog.add_post', 'blog.view_post'] } })
  })

  it('narrows to the token\'s permissions, and a narrowed token is never a superuser', async () => {
    const { token } = await createApiToken(db(), { userId: 'u1', name: 'Read only', permissions: ['blog.view_post', 'blog.delete_post'] })
    expect((await resolveApiToken(db(), token))!.access.permissions).toEqual(['blog.view_post'])

    const root = await createApiToken(db(), { userId: 'u2', name: 'Root, narrowed', permissions: ['blog.view_post'] })
    expect((await resolveApiToken(db(), root.token))!.access).toEqual({ isSuperuser: false, isStaff: true, permissions: ['blog.view_post'] })
    const full = await createApiToken(db(), { userId: 'u2', name: 'Root' })
    expect((await resolveApiToken(db(), full.token))!.access.isSuperuser).toBe(true)

    expect(apiTokenAccess({ isSuperuser: true, isStaff: true, permissions: ['a.b'] }, null)).toEqual({ isSuperuser: true, isStaff: true, permissions: ['a.b'] })
  })

  it('refuses unknown, expired and revoked tokens, and tokens of a banned user', async () => {
    expect(await resolveApiToken(db(), 'knit_not-a-token')).toBeNull()

    const soon = await createApiToken(db(), { userId: 'u1', name: 'Short', expiresAt: new Date(Date.now() + 60_000) })
    expect(await resolveApiToken(db(), soon.token)).not.toBeNull()
    expect(await resolveApiToken(db(), soon.token, new Date(Date.now() + 120_000))).toBeNull()

    const gone = await createApiToken(db(), { userId: 'u1', name: 'Gone' })
    apiTokenCache.set(hashApiToken(gone.token), { at: Date.now(), resolved: (await resolveApiToken(db(), gone.token))! })
    expect(await revokeApiToken(db(), gone.row.id, 'u2')).toBe(false) // not theirs
    expect(await revokeApiToken(db(), gone.row.id, 'u1')).toBe(true)
    expect(await revokeApiToken(db(), gone.row.id, 'u1')).toBe(false) // already revoked
    expect(await resolveApiToken(db(), gone.token)).toBeNull()
    expect(apiTokenCache.has(hashApiToken(gone.token))).toBe(false)
    expect((await listApiTokens(db(), 'u1')).map(r => r.name)).not.toContain('Gone')

    const banned = await createApiToken(db(), { userId: 'u3', name: 'Banned' })
    expect(await resolveApiToken(db(), banned.token)).toBeNull()
  })

  it('records the last use at most once a minute', async () => {
    const { row } = await createApiToken(db(), { userId: 'u1', name: 'Used' })
    const first = new Date('2026-01-01T10:00:00Z')
    await touchApiToken(db(), row, first)
    await touchApiToken(db(), row, new Date('2026-01-01T10:00:30Z'))
    const [stored] = await t.db.select().from(apiToken).where(eq(apiToken.id, row.id))
    expect(stored!.lastUsedAt).toEqual(first)
    await touchApiToken(db(), row, new Date('2026-01-01T10:02:00Z'))
    const [later] = await t.db.select().from(apiToken).where(eq(apiToken.id, row.id))
    expect(later!.lastUsedAt).toEqual(new Date('2026-01-01T10:02:00Z'))
  })
})

describe('where a token is refused', () => {
  it('refuses the admin, sign-in, token management, realtime and the developer tools', () => {
    for (const path of ['/api/_admin', '/api/_admin/users?page=2', '/api/auth/get-session', '/api/_knit/tokens', '/api/_knit/tokens/abc', '/api/_knit/dev/overview', '/api/_knit/setup', '/api/_realtime/sse']) {
      expect(apiTokenRefusedOn(path), path).toBe(true)
    }
    for (const path of ['/api/r/posts', '/api/blog/word-count', '/api/_knit/files', '/api/_administrators', '/api/authors']) {
      expect(apiTokenRefusedOn(path), path).toBe(false)
    }
  })
})

describe('CSRF', () => {
  const request = (headers: Record<string, string>): Parameters<typeof checkCsrf>[0] => ({
    method: 'POST',
    path: '/api/r/posts',
    header: name => headers[name],
    requestOrigin: 'https://app.example',
  })
  const foreign = { cookie: 'better-auth.session_token=abc', origin: 'https://evil.example' }

  it('lets a request with a token through, whatever its origin, only while tokens are on', () => {
    const withToken = request({ ...foreign, authorization: 'Bearer knit_abc' })
    expect(checkCsrf(withToken, { trustedOrigins: [], exempt: [], apiTokens: true })).toEqual({ ok: true })
    expect(checkCsrf(withToken, { trustedOrigins: [], exempt: [] }).ok).toBe(false)
    expect(checkCsrf(withToken, { trustedOrigins: [], exempt: [], apiTokens: false }).ok).toBe(false)
  })

  it('still blocks a cookie request from another origin, and other bearer schemes', () => {
    expect(checkCsrf(request(foreign), { trustedOrigins: [], exempt: [], apiTokens: true }).ok).toBe(false)
    expect(checkCsrf(request({ ...foreign, authorization: 'Bearer eyJhbGciOi' }), { trustedOrigins: [], exempt: [], apiTokens: true }).ok).toBe(false)
  })
})
