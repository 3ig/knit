/** `createCliAuth` builds the same BetterAuth configuration as the server, so CLI user creation works with the sign-in tables. */
import * as schema from '@knit-framework/core/schema'
import { createTestDatabase } from '@knit-framework/core/testing'
import { eq } from 'drizzle-orm'
import { join } from 'pathe'
import { describe, expect, it } from 'vitest'
import { createCliAuth } from '../../src/auth'

describe('createCliAuth', () => {
  it('creates a user on a database with the two-factor and passkey tables', async () => {
    const t = await createTestDatabase({ schema, migrationsDir: join(import.meta.dirname, '../../../../apps/web/server/database/migrations') })
    const db = t.db
    try {
      const auth = createCliAuth(db)
      const { user } = await auth.api.signUpEmail({ body: { name: 'Cli', email: 'cli@example.com', password: 'cli-password-1' } })
      const [row] = await db.select().from(schema.user).where(eq(schema.user.id, user.id))
      expect(row?.twoFactorEnabled).toBe(false)
      expect(await db.select().from(schema.passkey)).toEqual([])
    }
    finally {
      await t.close()
    }
  })
})
