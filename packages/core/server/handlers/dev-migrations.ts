/**
 * Dev-only (mounted by the schema module under `nuxt dev`): lets `pnpm manage showmigrations`,
 * `migrate`, `removemigration` and `check` work while the dev server holds PGlite. Requests must
 * carry the token from `<dataDir>.dev.json`, which only the local user can read.
 */
import { timingSafeEqual } from 'node:crypto'
import { DEV_BRIDGE_TOKEN_HEADER, type DevBridgeMigrateResult, type DevBridgeStatus } from '../../shared/dev-bridge'
import { applyMigrations, migrationStatus } from '../lib/migrations'
import { authTablesExist, hasAdminUser } from '../lib/setup'

function tokenMatches(given: string | undefined, expected: string): boolean {
  if (!given || !expected || given.length !== expected.length) return false
  return timingSafeEqual(Buffer.from(given), Buffer.from(expected))
}

export default defineEventHandler(async (event): Promise<DevBridgeStatus | DevBridgeMigrateResult> => {
  const { knit } = useRuntimeConfig()
  if (!tokenMatches(getRequestHeader(event, DEV_BRIDGE_TOKEN_HEADER), String(knit.devToken ?? ''))) {
    throw createError({ statusCode: 403, statusMessage: 'Invalid dev bridge token' })
  }
  const db = useDB()
  if (event.method === 'POST') {
    const applied = await applyMigrations(db, useMigrationSource())
    if (applied.length) useLogger('db').info(`Applied ${applied.length} migration(s) for \`manage migrate\`: ${applied.join(', ')}`)
    return { applied }
  }
  if (event.method !== 'GET') throw createError({ statusCode: 405, statusMessage: 'Use GET (status) or POST (apply migrations)' })
  return {
    migrations: await migrationStatus(db, useMigrationSource()),
    hasAdminUser: (await authTablesExist(db)) ? await hasAdminUser(db) : null,
  }
})
