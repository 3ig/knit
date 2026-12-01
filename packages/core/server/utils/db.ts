import { frameworkSchema } from '#framework/schema'
import { closeDatabase, createDatabase, resolveDatabaseUrl } from '../lib/db'

let _db: Framework.Database | undefined

/**
 * The project-wide Drizzle instance, typed with every layer's merged schema.
 * Backed by PGlite (zero-config embedded Postgres) at `runtimeConfig.framework.dataDir`,
 * or by Postgres (node-postgres) when `DATABASE_URL=postgres://…` is set.
 */
export function useDB(): Framework.Database {
  if (!_db) {
    const { framework } = useRuntimeConfig()
    const url = resolveDatabaseUrl()
    _db = createDatabase({ dataDir: resolveAppPath(framework.dataDir), schema: frameworkSchema, ...(url !== undefined ? { url } : {}) })
  }
  return _db
}

/** Flushes and closes the database. Called on Nitro shutdown so PGlite's data directory stays consistent. */
export async function closeDB(): Promise<void> {
  const db = _db
  _db = undefined
  if (db) await closeDatabase(db)
}
