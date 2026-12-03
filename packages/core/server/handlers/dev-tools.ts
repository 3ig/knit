/**
 * Dev-only (mounted by kernel/devtools-module.ts under `nuxt dev`): the JSON behind the Knit tab in
 * Nuxt DevTools.
 *
 * - `GET /api/_knit/dev/overview`: models, routes, tasks, mail, realtime, errors and migrations.
 * - `POST /api/_knit/dev/run-task` `{ name, payload? }`: enqueues a task through `enqueue()`.
 * - `POST /api/_knit/dev/migrate`: applies pending migrations.
 *
 * Callers need the dev bridge token in the `x-knit-dev-token` header, or the page's own token in the
 * cookie the page load sets, plus `Sec-Fetch-Site: same-origin` and a local or allowed `Host` (see
 * `devRequestAllowed`). Anything else gets 403.
 */
import { knitSchema } from '#knit/schema'
import { devRoutes } from '#knit/dev-routes'
import { endpointModules } from '#knit/endpoints'
import { DEV_BRIDGE_TOKEN_HEADER } from '../../shared/dev-bridge'
import { DEVTOOLS_COOKIE, DEVTOOLS_ROUTES, type DevMigrateResult, type DevOverview, type DevRoutesManifest, type DevRunTaskResult } from '../../shared/devtools'
import { getAdminModels } from '../lib/admin'
import { recentItems } from '../lib/dev/recent'
import { buildDevOverview, devRequestAllowed } from '../lib/dev/overview'
import { tableRowCounts, type TableRowCounts, type RowCountDatabase } from '../lib/row-counts'
import { getEndpoints, registerEndpointModules, type EndpointModule } from '../lib/endpoints'
import { applyMigrations, migrationStatus } from '../lib/migrations'
import { tablesOf } from '../lib/models/table'
import { getBroker } from '../lib/realtime'
import { enqueue, getTask, listTasks, queueStats, type QueueDatabase } from '../lib/tasks'

let endpointsLoaded = false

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
  const [rows, queue, migrations, broker] = await Promise.all([
    tableRowCounts(db as unknown as RowCountDatabase, tables).catch((): TableRowCounts => ({ counts: new Map(), approximate: new Set() })),
    backend === 'database' ? queueStats(db as unknown as QueueDatabase).catch(() => undefined) : Promise.resolve(undefined),
    migrationStatus(db, useMigrationSource()).catch((error: unknown) => ({ error: errorMessage(error) })),
    getBroker(),
  ])
  return buildDevOverview({
    tables,
    adminModels: getAdminModels(),
    rowCounts: rows.counts,
    approximateCounts: rows.approximate,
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
  const config = useKnitConfig().knit
  const allowed = devRequestAllowed({
    headerToken: getRequestHeader(event, DEV_BRIDGE_TOKEN_HEADER),
    cookieToken: getCookie(event, DEVTOOLS_COOKIE),
    fetchSite: getRequestHeader(event, 'sec-fetch-site'),
    host: getRequestHeader(event, 'host'),
  }, { devToken: config.devToken, cookieToken: config.devToolsToken, allowedHosts: config.dev.allowedHosts })
  if (!allowed) {
    throw createError({
      statusCode: 403,
      statusMessage: 'Dev tools: open the Knit tab in Nuxt DevTools on localhost (or a host in NUXT_KNIT_DEV_ALLOWED_HOSTS), or send the dev bridge token',
    })
  }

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
