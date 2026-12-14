/**
 * Sign-up settings: `signUpAllowed` (the rule the server, the pages and `check --deploy` share),
 * and BetterAuth with sign-up off: self-service sign-up is refused, admin-created users still work.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createAuth, signUpAllowed } from '../../server/lib/auth'
import { createTestDatabase, type TestDatabase } from '../../testing'
import { schema } from './fixtures'

describe('signUpAllowed', () => {
  it.each([
    [undefined, false],
    [{}, false],
    [{ allowSignup: true }, true],
    [{ allowSignup: false }, false],
    [{ enabled: false }, false],
    [{ enabled: false, allowSignup: true }, false],
    [{ enabled: true, allowSignup: true }, true],
  ])('%j → %s', (accounts, allowed) => {
    expect(signUpAllowed(accounts)).toBe(allowed)
  })
})

describe('BetterAuth with sign-up off', () => {
  let t: TestDatabase<typeof schema>
  beforeAll(async () => {
    t = await createTestDatabase({ schema })
  })
  afterAll(() => t.close())

  const users = async (): Promise<string[]> => (await t.db.select().from(schema.user)).map(u => u.email)

  it('refuses self-service sign-up and creates no user', async () => {
    const auth = createAuth({ db: t.db, secret: 'x'.repeat(32), rateLimit: false, disableSignUp: true })
    await expect(auth.api.signUpEmail({ body: { name: 'Eve', email: 'eve@example.com', password: 'correct horse battery' } })).rejects.toThrow()
    expect(await users()).not.toContain('eve@example.com')
  })

  it('still creates users through the admin API, and they can sign in', async () => {
    const auth = createAuth({ db: t.db, secret: 'x'.repeat(32), rateLimit: false, disableSignUp: true })
    const { user } = await auth.api.createUser({ body: { email: 'ada@example.com', password: 'correct horse battery', name: 'Ada', role: 'admin', data: { emailVerified: true } } })
    expect(user.email).toBe('ada@example.com')
    const signIn = await auth.api.signInEmail({ body: { email: 'ada@example.com', password: 'correct horse battery' } })
    expect(signIn.user.email).toBe('ada@example.com')
  })
})
