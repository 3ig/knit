import { is, sql } from 'drizzle-orm'
import { getTableConfig, PgTable } from 'drizzle-orm/pg-core'
import { frameworkSchema, schemaLayers } from '#framework/schema'

/**
 * Health check for load balancers, Docker's HEALTHCHECK and uptime monitors: 200 `{ ok: true }`
 * when the database answers, 503 `{ ok: false }` when it doesn't.
 *
 * The details (database version, layers, tables) describe the deployment, so they are only shown
 * under `nuxt dev` and to signed-in staff or superusers, never to anonymous visitors.
 */
export default defineEventHandler(async (event) => {
  const db = useDB()
  let version: string
  try {
    const result = await db.execute<{ version: string }>(sql`select version() as version`)
    version = result.rows[0]?.version ?? 'unknown'
  }
  catch (error) {
    useLogger('health').withError(error).error('Health check: the database did not answer')
    setResponseStatus(event, 503)
    return { ok: false }
  }

  const access = import.meta.dev ? undefined : await getAuthAccess(event).catch(() => undefined)
  if (!import.meta.dev && !(access?.isSuperuser || access?.isStaff)) return { ok: true }

  return {
    ok: true,
    database: version,
    layers: schemaLayers,
    tables: Object.values(frameworkSchema as Record<string, unknown>)
      .filter((value): value is PgTable => is(value, PgTable))
      .map(table => getTableConfig(table).name),
  }
})
