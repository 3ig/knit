import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import {
  checkRateLimit,
  configureRateLimit,
  databaseRateLimitStore,
  memoryRateLimitStore,
  pruneRateLimits,
  rateLimitHeaders,
  RateLimitError,
  resolveRateLimit,
  type RateLimitStore,
} from '../../server/lib/rate-limit'
import { resourceRateLimit } from '../../server/lib/resources'
import { knitRateLimit } from '../../server/database/schema'
import type { QueueDatabase } from '../../server/lib/tasks'
import { createTestDatabase, type TestDatabase } from '../../testing'
import { schema } from './fixtures'

let t: TestDatabase<typeof schema>
const db = (): QueueDatabase => t.db as unknown as QueueDatabase
const defaults = { writes: 120, uploads: 30, reads: 0 }
const use = (store: RateLimitStore, enabled = true): void => configureRateLimit({ enabled, store, defaults })

beforeAll(async () => {
  t = await createTestDatabase({ schema })
})
afterAll(async () => {
  configureRateLimit({ enabled: false, store: memoryRateLimitStore(), defaults: { writes: 0, uploads: 0, reads: 0 } })
  await t.close()
})
beforeEach(async () => {
  await t.db.delete(knitRateLimit)
})

for (const [name, store] of [['memory', () => memoryRateLimitStore()], ['database', () => databaseRateLimitStore(db)]] as const) {
  describe(`the ${name} store`, () => {
    beforeEach(() => use(store()))

    it('allows up to max in a window, then refuses', async () => {
      const results = []
      for (let i = 0; i < 4; i++) results.push(await checkRateLimit('writes|user:1', { max: 3, window: 60 }))
      expect(results.map(r => r.allowed)).toEqual([true, true, true, false])
      expect(results.map(r => r.remaining)).toEqual([2, 1, 0, 0])
      expect(results[3]!.resetAt.getTime()).toBeGreaterThan(Date.now() + 50_000)
    })

    it('counts callers and names apart', async () => {
      await checkRateLimit('writes|user:1', { max: 1 })
      expect((await checkRateLimit('writes|user:1', { max: 1 })).allowed).toBe(false)
      expect((await checkRateLimit('writes|user:2', { max: 1 })).allowed).toBe(true)
      expect((await checkRateLimit('uploads|user:1', { max: 1 })).allowed).toBe(true)
    })

    it('starts over when the window ends', async () => {
      await checkRateLimit('writes|user:1', { max: 1, window: 1 })
      expect((await checkRateLimit('writes|user:1', { max: 1, window: 1 })).allowed).toBe(false)
      await new Promise(resolve => setTimeout(resolve, 1100))
      expect((await checkRateLimit('writes|user:1', { max: 1, window: 1 })).allowed).toBe(true)
    })

    it('counts every one of many requests at once', async () => {
      const results = await Promise.all(Array.from({ length: 25 }, () => checkRateLimit('writes|ip:10.0.0.1', { max: 10 })))
      expect(results.filter(r => r.allowed)).toHaveLength(10)
    })
  })
}

describe('pruning', () => {
  it('deletes windows that have ended and keeps the rest', async () => {
    use(databaseRateLimitStore(db))
    await checkRateLimit('a', { max: 1, window: 1 })
    await checkRateLimit('b', { max: 1, window: 600 })
    await new Promise(resolve => setTimeout(resolve, 1100))
    expect(await pruneRateLimits(db())).toBe(1)
    expect((await t.db.select().from(knitRateLimit)).map(r => r.key)).toEqual(['b|600'])
  })
})

describe('a store that fails', () => {
  it('lets the request through', async () => {
    use({ hit: () => Promise.reject(new Error('relation "knit_rate_limit" does not exist')) })
    expect(await checkRateLimit('writes|user:1', { max: 1 })).toMatchObject({ allowed: true, remaining: 1 })
  })
})

describe('which rule applies', () => {
  it('uses the route\'s own rule, else the default per minute', () => {
    use(memoryRateLimitStore())
    expect(resolveRateLimit({ max: 5, window: 3600 }, 'writes')).toEqual({ max: 5, window: 3600 })
    expect(resolveRateLimit({ max: 5 }, 'reads')).toEqual({ max: 5, window: 60 })
    expect(resolveRateLimit(undefined, 'writes')).toEqual({ max: 120, window: 60 })
    expect(resolveRateLimit(undefined, 'uploads')).toEqual({ max: 30, window: 60 })
    expect(resolveRateLimit(undefined, 'reads')).toBeUndefined()
    expect(resolveRateLimit(false, 'writes')).toBeUndefined()
  })

  it('has no limits when turned off', () => {
    use(memoryRateLimitStore(), false)
    expect(resolveRateLimit(undefined, 'writes')).toBeUndefined()
    expect(resolveRateLimit({ max: 1 }, 'writes')).toBeUndefined()
  })

  it('reads a resource\'s option per kind', () => {
    expect(resourceRateLimit(undefined, 'read')).toBeUndefined()
    expect(resourceRateLimit(false, 'write')).toBe(false)
    expect(resourceRateLimit({ max: 9 }, 'read')).toEqual({ max: 9 })
    expect(resourceRateLimit({ read: { max: 300 }, write: false }, 'read')).toEqual({ max: 300 })
    expect(resourceRateLimit({ read: { max: 300 }, write: false }, 'write')).toBe(false)
    expect(resourceRateLimit({ read: { max: 300 } }, 'write')).toBeUndefined()
  })
})

describe('the 429', () => {
  it('carries Retry-After and the RateLimit headers', () => {
    const result = { allowed: false, limit: 3, remaining: 0, resetAt: new Date(Date.now() + 41_500) }
    const error = new RateLimitError(result)
    expect(error).toMatchObject({ statusCode: 429, data: { retryAfter: 42 } })
    expect(error.message).toBe('Too many requests. Try again in 42 seconds.')
    expect(rateLimitHeaders(result)).toEqual({ 'ratelimit-limit': '3', 'ratelimit-remaining': '0', 'ratelimit-reset': '42', 'retry-after': '42' })
    expect(rateLimitHeaders({ ...result, allowed: true, remaining: 2 })).not.toHaveProperty('retry-after')
  })
})
