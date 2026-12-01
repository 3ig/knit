import { knitSchema } from '#knit/schema'
import { closeDatabase, createDatabase } from '../lib/db'

let _db: Knit.Database | undefined

/**
 * The project-wide Drizzle instance, typed with every layer's merged schema.
 * Backed by PGlite (zero-config embedded Postgres) at `runtimeConfig.knit.dataDir`,
 * or by Postgres (node-postgres) when `DATABASE_URL=postgres://…` is set.
 */
export function useDB(): Knit.Database {
  if (!_db) {
    const { knit, databaseUrl, databaseDirectUrl } = useKnitConfig()
    _db = createDatabase({
      dataDir: resolveAppPath(knit.dataDir),
      schema: knitSchema,
      ...(databaseUrl ? { url: databaseUrl, postgres: { ...knit.database, directUrl: databaseDirectUrl } } : {}),
    })
  }
  return _db
}

/** Flushes and closes the database. Called on Nitro shutdown so PGlite's data directory stays consistent. */
export async function closeDB(): Promise<void> {
  const db = _db
  _db = undefined
  if (db) await closeDatabase(db)
}
