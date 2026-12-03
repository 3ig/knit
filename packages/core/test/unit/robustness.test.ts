import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { eq } from 'drizzle-orm'
import { createStorage } from 'unstorage'
import fsDriver from 'unstorage/drivers/fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { user } from '../../server/database/schema'
import { BodyTooLargeError, bodyLimitFor, checkDeclaredBody, MULTIPART_OVERHEAD, readBodyWithLimit } from '../../server/lib/body-limit'
import { boundedMemoryDriver, createCache, createCacheDriver, sweepExpiredEntries } from '../../server/lib/cache'
import { sanitizeRequestPath } from '../../server/lib/logger/request-path'
import { createFirstAdmin, hasAdminUser } from '../../server/lib/setup'
import { createTestDatabase, type TestDatabase } from '../../testing'
import { schema } from './fixtures'

describe('cache eviction', () => {
  it('evicts the least recently used entry past maxEntries', async () => {
    const storage = createStorage({ driver: boundedMemoryDriver({ maxEntries: 3, sweepInterval: 0 }) })
    const cache = createCache(storage, 0)
    await cache.set('a', 1)
    await cache.set('b', 2)
    await cache.set('c', 3)
    expect(await cache.get('a')).toBe(1) // a is now the most recently used
    await cache.set('d', 4)
    expect(await cache.get('b')).toBeUndefined()
    expect(await cache.get('a')).toBe(1)
    expect(await cache.get('c')).toBe(3)
    expect(await cache.get('d')).toBe(4)
    expect(await storage.getKeys()).toHaveLength(3)
  })

  it('drops expired entries without them being read', async () => {
    let now = 1_000_000
    const driver = boundedMemoryDriver({ maxEntries: 100, sweepInterval: 0, now: () => now })
    const storage = createStorage({ driver })
    await storage.setItem('short', 'x', { ttl: 1 })
    await storage.setItem('forever', 'y')
    now += 1500
    const { data, sweep } = driver.getInstance!() as { data: Map<string, unknown>, sweep: () => void }
    expect(data.size).toBe(2)
    sweep()
    expect([...data.keys()]).toEqual(['forever'])
    expect(await storage.getItem('forever')).toBe('y')
  })

  it('treats an expired memory entry as missing', async () => {
    let now = 0
    const storage = createStorage({ driver: boundedMemoryDriver({ sweepInterval: 0, now: () => now }) })
    await storage.setItem('k', 'v', { ttl: 2 })
    expect(await storage.hasItem('k')).toBe(true)
    now = 2000
    expect(await storage.hasItem('k')).toBe(false)
    expect(await storage.getItem('k')).toBeNull()
  })

  it('is the default memory driver, bounded by maxEntries', async () => {
    const driver = await createCacheDriver({ driver: 'memory', base: '', url: '', maxEntries: 2 })
    const storage = createStorage({ driver })
    for (const key of ['a', 'b', 'c']) await storage.setItem(key, key)
    expect(await storage.getKeys()).toEqual(['b', 'c'])
    await storage.dispose()
  })

  it('sweeps expired useCache() entries from the fs driver', async () => {
    const base = mkdtempSync(join(tmpdir(), 'knit-cache-'))
    try {
      const driver = fsDriver({ base })
      const cache = createCache(createStorage({ driver }), 0)
      await cache.set('old', 'stale', { ttl: 1 })
      await cache.set('blog:stats', { posts: 3 }, { ttl: 3600 })
      await cache.set('pinned', true)
      expect(await sweepExpiredEntries(driver, Date.now() + 2000)).toBe(1)
      const keys = await driver.getKeys('', {})
      expect(keys.some(k => k.endsWith('old'))).toBe(false)
      expect(await cache.get('blog:stats')).toEqual({ posts: 3 })
      expect(await cache.get('pinned')).toBe(true)
    }
    finally {
      rmSync(base, { recursive: true, force: true })
    }
  })
})

describe('request paths in logs', () => {
  it('masks the password-reset token and drops its query', () => {
    expect(sanitizeRequestPath('/api/auth/reset-password/abc123XYZ?callbackURL=%2Faccounts')).toBe('/api/auth/reset-password/[redacted]')
  })

  it('drops tokens and OAuth codes from the query string', () => {
    expect(sanitizeRequestPath('/api/auth/verify-email?token=eyJhbGci&callbackURL=/')).toBe('/api/auth/verify-email')
    expect(sanitizeRequestPath('/api/auth/callback/github?code=abc&state=def')).toBe('/api/auth/callback/github')
    expect(sanitizeRequestPath('/accounts/password-reset/confirm?token=t0k3n')).toBe('/accounts/password-reset/confirm')
  })

  it('keeps harmless query keys and plain paths', () => {
    expect(sanitizeRequestPath('/api/r/posts?page=2&q=alice&limit=10')).toBe('/api/r/posts?page=2&limit=10')
    expect(sanitizeRequestPath('/admin/blog_post')).toBe('/admin/blog_post')
  })
})

describe('body size limit', () => {
  const settings = { maxBodySize: 1024, maxBodySizeExempt: ['/api/imports/'], uploadMaxSize: 10_000 }

  it('picks the limit per route', () => {
    expect(bodyLimitFor('POST', '/api/auth/sign-in/email', settings)).toBe(1024)
    expect(bodyLimitFor('GET', '/api/auth/session', settings)).toBe(0)
    expect(bodyLimitFor('POST', '/api/_knit/files', settings)).toBe(10_000 + MULTIPART_OVERHEAD)
    expect(bodyLimitFor('POST', '/api/_knit/files?x=1', settings)).toBe(10_000 + MULTIPART_OVERHEAD)
    expect(bodyLimitFor('PUT', '/api/imports/csv', settings)).toBe(0)
    expect(bodyLimitFor('PATCH', '/api/r/posts/1', { ...settings, maxBodySize: 0 })).toBe(0)
  })

  it('judges the declared length, and streams chunked bodies', () => {
    expect(checkDeclaredBody({ contentLength: '2048' }, 1024)).toBe('too-large')
    expect(checkDeclaredBody({ contentLength: '1024' }, 1024)).toBe('ok')
    expect(checkDeclaredBody({ transferEncoding: 'chunked' }, 1024)).toBe('stream')
    expect(checkDeclaredBody({}, 1024)).toBe('ok')
    expect(checkDeclaredBody({ contentLength: '999999' }, 0)).toBe('ok')
  })

  it('reads a body within the limit', async () => {
    const body = await readBodyWithLimit(Readable.from([Buffer.from('hello '), Buffer.from('world')]), 11)
    expect(body.toString()).toBe('hello world')
  })

  it('stops a body past the limit without buffering it', async () => {
    let produced = 0
    const endless = new Readable({
      read() {
        produced++
        this.push(Buffer.alloc(1024))
      },
    })
    await expect(readBodyWithLimit(endless, 4096)).rejects.toBeInstanceOf(BodyTooLargeError)
    // Paused: at most the stream's read-ahead buffer more, then nothing.
    await new Promise(resolve => setTimeout(resolve, 20))
    const after = produced
    await new Promise(resolve => setTimeout(resolve, 20))
    expect(produced).toBe(after)
    expect(produced).toBeLessThan(128)
    endless.destroy()
  })
})

describe('first-admin setup', () => {
  let t: TestDatabase<typeof schema>
  beforeAll(async () => {
    t = await createTestDatabase({ schema })
  })
  afterAll(async () => {
    await t.close()
  })

  it('finds an admin only in the role list', async () => {
    await t.db.insert(user).values([
      { id: 'u1', name: 'u1', email: 'u1@example.com', role: 'user' },
      { id: 'u2', name: 'u2', email: 'u2@example.com', role: 'staff,administrator' },
      { id: 'u3', name: 'u3', email: 'u3@example.com', role: null },
    ])
    expect(await hasAdminUser(t.db)).toBe(false)
    await t.db.update(user).set({ role: 'staff, admin' }).where(eq(user.id, 'u2'))
    expect(await hasAdminUser(t.db)).toBe(true)
    await t.db.update(user).set({ role: 'admin' }).where(eq(user.id, 'u2'))
    expect(await hasAdminUser(t.db)).toBe(true)
    await t.db.delete(user)
  })

  it('creates one admin when setup requests race', async () => {
    let created = 0
    const create = (id: string) => async (): Promise<string> => {
      // Yield between the check and the write, where an unguarded check-then-create races.
      await new Promise(resolve => setTimeout(resolve, 5))
      await t.db.insert(user).values({ id, name: id, email: `${id}@example.com`, role: 'admin' })
      created++
      return id
    }
    const results = await Promise.all(['a1', 'a2', 'a3'].map(id => createFirstAdmin(t.db, create(id))))
    expect(created).toBe(1)
    // Which request wins depends on the backend (PGlite queues them in order; Postgres hands the lock to any).
    expect(results.filter(Boolean)).toHaveLength(1)
    expect(await createFirstAdmin(t.db, create('a4'))).toBeNull()
  })
})
