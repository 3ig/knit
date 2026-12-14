/**
 * `createCliAuth` builds the same BetterAuth configuration as the server, so CLI user creation
 * (`pnpm manage createsuperuser`) works with the sign-in tables, and with sign-up off: the CLI
 * creates users through BetterAuth's admin API and never allows sign-up itself.
 */
import * as schema from '@knit-framework/core/schema'
import { createTestDatabase } from '@knit-framework/core/testing'
import { eq } from 'drizzle-orm'
import { join } from 'pathe'
import { describe, expect, it } from 'vitest'
import { createCliAuth } from '../../src/auth'

describe('createCliAuth', () => {
  it('creates an admin on a database with the two-factor and passkey tables, with sign-up off', async () => {
    const t = await createTestDatabase({ schema, migrationsDir: join(import.meta.dirname, '../../../../apps/web/server/database/migrations') })
    const db = t.db
    try {
      const auth = createCliAuth(db)
      await expect(auth.api.signUpEmail({ body: { name: 'Eve', email: 'eve@example.com', password: 'eve-password-1' } })).rejects.toThrow()
      // What createsuperuser does.
      const { user } = await auth.api.createUser({ body: { name: 'Cli', email: 'cli@example.com', password: 'cli-password-1', role: 'admin', data: { emailVerified: true } } })
      expect(user).toMatchObject({ email: 'cli@example.com', role: 'admin' })
      const [row] = await db.select().from(schema.user).where(eq(schema.user.id, user.id))
      expect(row?.twoFactorEnabled).toBe(false)
      expect((await db.select().from(schema.user)).map(u => u.email)).toEqual(['cli@example.com'])
      expect(await db.select().from(schema.passkey)).toEqual([])
    }
    finally {
      await t.close()
    }
  })
})
