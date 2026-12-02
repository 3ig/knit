/**
 * Dev-only (mounted by kernel/devtools-module.ts under `nuxt dev`): the JSON behind the Knit tab in
 * Nuxt DevTools.
 *
 * - `GET /api/_knit/dev/overview`: models, routes, tasks, mail, realtime, errors and migrations.
 * - `POST /api/_knit/dev/run-task` `{ name, payload? }`: enqueues a task through `enqueue()`.
 * - `POST /api/_knit/dev/migrate`: applies pending migrations.
 *
 * Callers need the dev token: the `x-knit-dev-token` header (the dev bridge), or the cookie the
 * page sets plus `Sec-Fetch-Site: same-origin` (see `devRequestAllowed`). Anything else gets 403.
 */
import { sql, type SQL } from 'drizzle-orm'
import { getTableConfig, type PgTable } from 'drizzle-orm/pg-core'
import { knitSchema } from '#knit/schema'
import { devRoutes } from '#knit/dev-routes'
import { endpointModules } from '#knit/endpoints'
import { DEV_BRIDGE_TOKEN_HEADER } from '../../shared/dev-bridge'
import { DEVTOOLS_COOKIE, DEVTOOLS_ROUTES, type DevMigrateResult, type DevOverview, type DevRoutesManifest, type DevRunTaskResult } from '../../shared/devtools'
import { getAdminModels } from '../lib/admin'
import { recentItems } from '../lib/dev/recent'
import { buildDevOverview, devRequestAllowed } from '../lib/dev/overview'
import { getEndpoints, registerEndpointModules, type EndpointModule } from '../lib/endpoints'
import { applyMigrations, migrationStatus } from '../lib/migrations'
import { tablesOf } from '../lib/models/table'
import { getBroker } from '../lib/realtime'
import { enqueue, getTask, listTasks, queueStats, type QueueDatabase } from '../lib/tasks'

let endpointsLoaded = false

function qualified(table: PgTable): { label: string, ref: SQL, regclass: string } {
  const { name, schema } = getTableConfig(table)
  const quote = (id: string): string => `"${id.replace(/"/g, '""')}"`
  return {
    label: name,
    ref: schema ? sql`${sql.identifier(schema)}.${sql.identifier(name)}` : sql`${sql.identifier(name)}`,
    regclass: schema ? `${quote(schema)}.${quote(name)}` : quote(name),
  }
}

/** Row count per table name, in two queries; tables that don't exist yet are left out. */
async function rowCounts(tables: readonly PgTable[]): Promise<Map<string, number | null>> {
  const counts = new Map<string, number | null>()
  if (!tables.length) return counts
  const db = useDB()
  const refs = tables.map(qualified)
  const exists = sql.join(refs.map((r, i) => sql`to_regclass(${r.regclass}::text) is not null as ${sql.identifier(`e${i}`)}`), sql`, `)
  const { rows: [existing] } = await db.execute<Record<string, boolean>>(sql`select ${exists}`)
  const present = refs.filter((_r, i) => existing?.[`e${i}`] === true)
  if (!present.length) return counts
  const columns = sql.join(present.map((r, i) => sql`(select count(*)::int from ${r.ref}) as ${sql.identifier(`c${i}`)}`), sql`, `)
  const { rows } = await db.execute<Record<string, number>>(sql`select ${columns}`)
  present.forEach((r, i) => counts.set(r.label, Number(rows[0]?.[`c${i}`] ?? 0)))
  return counts
}

function errorMessage(error: unknown): string {
  return (error instanceof Error ? error.message : String(error)).split('\n')[0] ?? ''
}

async function overview(): Promise<DevOverview> {
  const db = useDB()
  const tables = Object.values(tablesOf(knitSchema as Record<string, unknown>))
  if (!endpointsLoaded) {
    registerEndpointModules(endpointModules as unknown as EndpointModule[])
    endpointsLoaded = true
  }
  const backend = useKnitConfig().knit.tasks.backend
  const [counts, queue, migrations, broker] = await Promise.all([
    rowCounts(tables).catch(() => new Map<string, number | null>()),
    backend === 'database' ? queueStats(db as unknown as QueueDatabase).catch(() => undefined) : Promise.resolve(undefined),
    migrationStatus(db, useMigrationSource()).catch((error: unknown) => ({ error: errorMessage(error) })),
    getBroker(),
  ])
  return buildDevOverview({
    tables,
    adminModels: getAdminModels(),
    rowCounts: counts,
    routes: devRoutes as DevRoutesManifest,
    resources: useResourceRegistry(),
    resourcePrefix: resourcePrefix(),
    endpoints: getEndpoints(),
    tasks: listTasks(),
    taskBackend: backend,
    queue,
    taskRuns: recentItems('tasks'),
    mail: recentItems('mail'),
    errors: recentItems('errors'),
    channels: useRealtimeChannels(),
    subscriberCounts: broker.subscriberCounts(),
    realtimeBackend: broker.backend.name,
    migrations,
  })
}

async function runTask(body: unknown): Promise<DevRunTaskResult> {
  const input = (body && typeof body === 'object' ? body : {}) as { name?: unknown, payload?: unknown }
  const task = typeof input.name === 'string' ? getTask(input.name) : undefined
  if (!task) throw createError({ statusCode: 404, statusMessage: `No task named "${String(input.name)}"` })
  try {
    const info = await enqueue(task, input.payload ?? {})
    return { id: info.id, name: info.name, status: info.status, error: info.error }
  }
  catch (error) {
    return { id: null, name: task.definition.name, status: 'failed', error: errorMessage(error) }
  }
}

export default defineEventHandler(async (event): Promise<DevOverview | DevRunTaskResult | DevMigrateResult> => {
  const allowed = devRequestAllowed({
    headerToken: getRequestHeader(event, DEV_BRIDGE_TOKEN_HEADER),
    cookieToken: getCookie(event, DEVTOOLS_COOKIE),
    fetchSite: getRequestHeader(event, 'sec-fetch-site'),
  }, String(useRuntimeConfig().knit.devToken ?? ''))
  if (!allowed) throw createError({ statusCode: 403, statusMessage: 'Dev tools: open the Knit tab in Nuxt DevTools, or send the dev bridge token' })

  setResponseHeader(event, 'cache-control', 'no-store')
  const path = event.path.split('?')[0]
  if (path === DEVTOOLS_ROUTES.overview) {
    if (event.method !== 'GET') throw createError({ statusCode: 405, statusMessage: 'Use GET' })
    return overview()
  }
  if (event.method !== 'POST') throw createError({ statusCode: 405, statusMessage: 'Use POST' })
  if (path === DEVTOOLS_ROUTES.runTask) return runTask(await readBody(event))
  const applied = await applyMigrations(useDB(), useMigrationSource())
  if (applied.length) useLogger('db').info(`Applied ${applied.length} migration(s) from the Knit DevTools tab: ${applied.join(', ')}`)
  return { applied }
})
