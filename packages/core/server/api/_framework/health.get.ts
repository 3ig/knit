import { is, sql } from 'drizzle-orm'
import { getTableConfig, PgTable } from 'drizzle-orm/pg-core'
import { frameworkSchema, schemaLayers } from '#framework/schema'

/** Kernel health check: confirms PGlite boots and reports discovered layer schemas. */
export default defineEventHandler(async () => {
  const db = useDB()
  const result = await db.execute<{ version: string }>(sql`select version() as version`)
  return {
    ok: true,
    database: result.rows[0]?.version ?? 'unknown',
    layers: schemaLayers,
    tables: Object.values(frameworkSchema as Record<string, unknown>)
      .filter((value): value is PgTable => is(value, PgTable))
      .map(table => getTableConfig(table).name),
  }
})
