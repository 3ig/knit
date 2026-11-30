import { frameworkSchema } from '#framework/schema'
import { createDatabase } from '../lib/db'

let _db: Framework.Database | undefined

/**
 * The project-wide Drizzle instance, typed with every layer's merged schema.
 * Backed by PGlite (zero-config embedded Postgres) at `runtimeConfig.framework.dataDir`.
 */
export function useDB(): Framework.Database {
  if (!_db) {
    const { framework } = useRuntimeConfig()
    _db = createDatabase({ dataDir: framework.dataDir, schema: frameworkSchema })
  }
  return _db
}

/** Flushes and closes PGlite. Called on Nitro shutdown so the data directory stays consistent. */
export async function closeDB(): Promise<void> {
  const db = _db
  _db = undefined
  if (db && !db.$client.closed) await db.$client.close()
}
