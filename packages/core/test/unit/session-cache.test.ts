/**
 * What a session read costs: with the cookie cache, a read within the cache time makes no query;
 * a fresh read (writes, the admin) always asks the database.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { eq } from 'drizzle-orm'
import { createAuth } from '../../server/lib/auth'
import { hasSessionCookie, sessionCacheExpiry } from '../../shared/auth'
import { createTestDatabase, type TestDatabase } from '../../testing'
import { schema } from './fixtures'

let t: TestDatabase<typeof schema>
let queries = 0

beforeAll(async () => {
  t = await createTestDatabase({ schema })
  const client = (t.db as unknown as { $client: { query: (...args: unknown[]) => unknown } }).$client
  const query = client.query.bind(client)
  client.query = (...args: unknown[]) => {
    queries++
    return query(...args)
  }
})
afterAll(() => t.close())

function cookieHeader(headers: Headers, previous = ''): string {
  const jar = new Map(previous.split('; ').filter(Boolean).map(c => [c.slice(0, c.indexOf('=')), c] as const))
  for (const line of headers.getSetCookie()) {
    const pair = line.split(';')[0]!
    jar.set(pair.slice(0, pair.indexOf('=')), pair)
  }
  return [...jar.values()].join('; ')
}

async function signedUp(auth: ReturnType<typeof createAuth>, email: string): Promise<string> {
  const signUp = await auth.api.signUpEmail({ body: { name: 'Ada', email, password: 'correct horse battery' }, returnHeaders: true })
  return cookieHeader(signUp.headers)
}

async function counted<T>(run: () => Promise<T>): Promise<{ result: T, queries: number }> {
  queries = 0
  const result = await run()
  return { result, queries }
}

describe('session reads', () => {
  it('asks the database every time without the cache', async () => {
    const auth = createAuth({ db: t.db, secret: 'x'.repeat(32), rateLimit: false })
    const cookie = await signedUp(auth, 'ada@example.com')
    expect(cookie).not.toContain('session_data')
    const read = await counted(() => auth.api.getSession({ headers: new Headers({ cookie }) }))
    expect(read.result?.user.email).toBe('ada@example.com')
    expect(read.queries).toBeGreaterThan(0)
  })

  it('answers cached reads without a query, and fresh reads from the database', async () => {
    const auth = createAuth({ db: t.db, secret: 'x'.repeat(32), rateLimit: false, sessionCache: 60 })
    const cookie = await signedUp(auth, 'grace@example.com')
    expect(cookie).toContain('better-auth.session_data=')
    const headers = new Headers({ cookie })

    // The first read fills the permissions cache; the session itself comes from the cookie.
    await auth.api.getSession({ headers })
    const cached = await counted(() => auth.api.getSession({ headers }))
    expect(cached.result?.user.email).toBe('grace@example.com')
    expect(cached.result?.access).toEqual({ isSuperuser: false, isStaff: false, permissions: [] })
    expect(cached.queries).toBe(0)

    const fresh = await counted(() => auth.api.getSession({ headers, query: { disableCookieCache: true } }))
    expect(fresh.result?.user.email).toBe('grace@example.com')
    expect(fresh.queries).toBeGreaterThan(0)
  })

  it('a fresh read sees a ban and a role change at once; a cached read within the cache time does not', async () => {
    const auth = createAuth({ db: t.db, secret: 'x'.repeat(32), rateLimit: false, sessionCache: 60 })
    const cookie = await signedUp(auth, 'linus@example.com')
    const headers = new Headers({ cookie })
    await auth.api.getSession({ headers })
    await t.db.update(schema.user).set({ role: 'admin' }).where(eq(schema.user.email, 'linus@example.com'))

    const cached = await auth.api.getSession({ headers })
    expect(cached?.access.isSuperuser).toBe(false)
    const fresh = await auth.api.getSession({ headers, query: { disableCookieCache: true } })
    expect(fresh?.user.role).toBe('admin')
    expect(fresh?.access.isSuperuser).toBe(true)
  })

  it('a revoked session fails a fresh read', async () => {
    const auth = createAuth({ db: t.db, secret: 'x'.repeat(32), rateLimit: false, sessionCache: 60 })
    const cookie = await signedUp(auth, 'ken@example.com')
    const headers = new Headers({ cookie })
    await t.db.delete(schema.session)
    expect(await auth.api.getSession({ headers, query: { disableCookieCache: true } })).toBeNull()
  })
})

describe('hasSessionCookie', () => {
  it('finds the session cookie, plain or secure', () => {
    expect(hasSessionCookie('theme=dark; better-auth.session_token=abc.def')).toBe(true)
    expect(hasSessionCookie('__Secure-better-auth.session_token=abc')).toBe(true)
    expect(hasSessionCookie('theme=dark; knit_locale=en')).toBe(false)
    expect(hasSessionCookie('x-better-auth.session_token=abc')).toBe(false)
    expect(hasSessionCookie(undefined)).toBe(false)
  })
})

describe('sessionCacheExpiry', () => {
  it('drops the cache cookies the request carried, chunks included', () => {
    expect(sessionCacheExpiry('better-auth.session_token=a; better-auth.session_data=b')).toEqual([
      'better-auth.session_data=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax',
    ])
    expect(sessionCacheExpiry('__Secure-better-auth.session_data.0=b; __Secure-better-auth.session_data.1=c')).toEqual([
      '__Secure-better-auth.session_data.0=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax; Secure',
      '__Secure-better-auth.session_data.1=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax; Secure',
    ])
  })

  it('also drops one the response sets, and does nothing without any', () => {
    expect(sessionCacheExpiry('better-auth.session_token=a')).toEqual([])
    expect(sessionCacheExpiry(undefined)).toEqual([])
    expect(sessionCacheExpiry('better-auth.session_token=a', ['better-auth.session_data=new; Max-Age=60; Path=/'])).toEqual([
      'better-auth.session_data=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax',
    ])
    expect(sessionCacheExpiry('better-auth.session_data=b', ['better-auth.session_data=new; Max-Age=60; Path=/'])).toHaveLength(1)
  })
})
