/**
 * Dev-only (mounted by the schema module under `nuxt dev`): what the dev server did recently, for
 * the `knit` MCP server's `knit_errors`, `knit_outbox` and `knit_tasks`. Requests carry the token
 * from `<dataDir>.dev.json`, like the migrations route.
 */
import { timingSafeEqual } from 'node:crypto'
import { desc, inArray } from 'drizzle-orm'
import { DEV_BRIDGE_RECENT_ROUTES, DEV_BRIDGE_TOKEN_HEADER, type DevBridgeErrors, type DevBridgeOutbox, type DevBridgeTasks } from '../../shared/dev-bridge'
import { recentItems } from '../lib/dev/recent'
import { knitTask, queueStats, type QueueDatabase } from '../lib/tasks'

function tokenMatches(given: string | undefined, expected: string): boolean {
  if (!given || !expected || given.length !== expected.length) return false
  return timingSafeEqual(Buffer.from(given), Buffer.from(expected))
}

export default defineEventHandler(async (event): Promise<DevBridgeErrors | DevBridgeOutbox | DevBridgeTasks> => {
  if (!tokenMatches(getRequestHeader(event, DEV_BRIDGE_TOKEN_HEADER), String(useRuntimeConfig().knit.devToken ?? ''))) {
    throw createError({ statusCode: 403, statusMessage: 'Invalid dev bridge token' })
  }
  const path = event.path.split('?')[0]
  if (path === DEV_BRIDGE_RECENT_ROUTES.errors) return { errors: recentItems('errors') }
  if (path === DEV_BRIDGE_RECENT_ROUTES.outbox) return { mail: recentItems('mail') }

  const backend = useKnitConfig().knit.tasks.backend
  const result: DevBridgeTasks = { backend, runs: recentItems('tasks') }
  if (backend === 'database') {
    const db = useDB() as unknown as QueueDatabase
    result.queue = await queueStats(db)
    const rows = await db.select().from(knitTask)
      .where(inArray(knitTask.status, ['pending', 'running', 'failed']))
      .orderBy(desc(knitTask.createdAt))
      .limit(50)
    result.rows = rows.map(row => ({ id: row.id, name: row.name, status: row.status, attempts: row.attempts, maxAttempts: row.maxAttempts, runAt: row.runAt.toISOString(), error: row.error }))
  }
  return result
})
