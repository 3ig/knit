import { createApiToken } from '@knit-framework/core/api-tokens'
import { closeDatabase, createDatabase } from '@knit-framework/core/db'
import { knitError } from '@knit-framework/core/errors'
import { resolveAccess } from '@knit-framework/core/permissions'
import * as coreSchema from '@knit-framework/core/schema'
import { defineCommand } from 'citty'
import { eq } from 'drizzle-orm'
import { assertAuthTables } from '../auth'
import { loadProjectConfig } from '../platform'

export default defineCommand({
  meta: {
    name: 'createtoken',
    description: 'Create an API token for a user and print it once (for scripts, CI and other servers).',
  },
  args: {
    email: { type: 'positional', description: 'Email address of the user the token acts as', required: true },
    name: { type: 'string', description: 'A label to tell tokens apart', default: 'CLI' },
    expires: { type: 'string', description: 'Days until the token expires (default: never, or the site\'s longest lifetime)' },
    permission: { type: 'string', description: 'Narrow the token to these permissions, comma-separated (default: everything the user may do)' },
  },
  async run({ args }) {
    const { project, config } = await loadProjectConfig()
    const settings = config.knit.auth.apiTokens
    const email = args.email.trim()
    const days = args.expires === undefined ? undefined : Number(args.expires)
    if (days !== undefined && (!Number.isInteger(days) || days < 1)) throw knitError('KNIT_E2001', `--expires must be a whole number of days, got "${args.expires}".`)
    const permissions = args.permission ? args.permission.split(',').map(p => p.trim()).filter(Boolean) : null

    const db = createDatabase({ dataDir: project.dataDir, url: project.databaseUrl, schema: coreSchema })
    try {
      await assertAuthTables(db)
      const user = await db.query.user.findFirst({ where: eq(coreSchema.user.email, email) })
      if (!user) throw knitError('KNIT_E1905', `No user with email "${email}".`)
      if (permissions) {
        const held = new Set((await resolveAccess(db, user)).permissions)
        const missing = permissions.filter(p => !held.has(p))
        if (missing.length) throw knitError('KNIT_E2001', `${user.email} does not have: ${missing.join(', ')}. A token can only be narrowed to permissions its user holds.`)
      }
      const { token, row } = await createApiToken(db as unknown as Parameters<typeof createApiToken>[0], {
        userId: user.id,
        name: args.name,
        permissions,
        expiresAt: days ? new Date(Date.now() + days * 86_400_000) : null,
        maxLifetimeDays: settings.maxLifetime,
      })
      if (!settings.enabled) console.error('Note: API tokens are turned off (NUXT_KNIT_AUTH_API_TOKENS_ENABLED=true turns them on), so the server will not accept this token yet.')
      console.error(`Token "${row.name}" for ${user.email}${row.expiresAt ? `, expires ${row.expiresAt.toISOString().slice(0, 10)}` : ', no expiry'}. It is shown this once:`)
      console.log(token)
    }
    finally {
      await closeDatabase(db)
    }
  },
})
