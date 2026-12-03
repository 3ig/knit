/**
 * Core scheduled task: deletes rate limit windows that have ended from `knit_rate_limit`, every
 * hour. Runs in the server and in `manage worker` / `manage runtask`, so it imports from the library.
 */
import { pruneRateLimits } from '../lib/rate-limit'
import { defineTask, type QueueDatabase } from '../lib/tasks'

export const pruneRateLimitWindows = defineTask({
  name: 'knit.prune-rate-limits',
  description: 'Delete rate limit counts whose window has ended.',
  schedule: '41 * * * *',
  async run(_payload: Record<string, never>, ctx) {
    const deleted = await pruneRateLimits(ctx.db as unknown as QueueDatabase)
    return { deleted }
  },
})
