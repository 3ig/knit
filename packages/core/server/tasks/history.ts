/**
 * Core scheduled task: deletes model change history (`knit_history`) older than
 * `NUXT_KNIT_HISTORY_KEEP_DAYS` days, every night. With the default (0) it keeps everything.
 * Runs in the server and in `manage worker` / `manage runtask`, so it imports from the library.
 */
import { pruneHistory, type ModelDatabase } from '../lib/models'
import { historySettings } from '../lib/models/history'
import { defineTask } from '../lib/tasks'

export const pruneModelHistory = defineTask({
  name: 'knit.prune-history',
  description: 'Delete model change history older than NUXT_KNIT_HISTORY_KEEP_DAYS days (0 keeps it).',
  schedule: '17 3 * * *',
  async run(_payload: Record<string, never>, ctx) {
    const keepDays = historySettings().keepDays
    if (!keepDays) return { deleted: 0, keepDays }
    const deleted = await pruneHistory(ctx.db as unknown as ModelDatabase, keepDays)
    if (deleted) ctx.log(`Deleted ${deleted} history entr${deleted === 1 ? 'y' : 'ies'} older than ${keepDays} days`)
    return { deleted, keepDays }
  },
})
