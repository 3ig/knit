/**
 * Admin history writer (Django: `LogEntry.objects.log_action`).
 */
import { and, desc, eq } from 'drizzle-orm'
import { adminLogEntry, user } from '../../database/schema'
import type { AdminActionFlag, AdminChangeMessage, AdminLogEntry } from '../../../shared/admin'
import { getAdminModel, type AdminDatabase } from './registry'
import { getLogger } from '../logger'

export interface AdminLogInput {
  userId: string | null
  model: string
  objectId: string | number
  objectRepr: string
  actionFlag: AdminActionFlag
  changeMessage?: AdminChangeMessage
}

const REPR_LIMIT = 200

/** Reads history entries, newest first, with user and model labels. */
export async function readAdminLog(
  db: AdminDatabase,
  filter: { model?: string, objectId?: string | number },
  limit: number,
): Promise<AdminLogEntry[]> {
  const conditions = [
    filter.model ? eq(adminLogEntry.model, filter.model) : undefined,
    filter.objectId !== undefined ? eq(adminLogEntry.objectId, String(filter.objectId)) : undefined,
  ].filter(c => c !== undefined)
  const rows = await db
    .select({ entry: adminLogEntry, email: user.email, name: user.name })
    .from(adminLogEntry)
    .leftJoin(user, eq(adminLogEntry.userId, user.id))
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(desc(adminLogEntry.actionTime), desc(adminLogEntry.id))
    .limit(limit)

  return rows.map(({ entry, email, name }) => ({
    id: entry.id,
    actionTime: entry.actionTime.toISOString(),
    userId: entry.userId,
    userLabel: name ?? email ?? null,
    model: entry.model,
    modelLabel: getAdminModel(entry.model)?.config.label ?? entry.model,
    objectId: entry.objectId,
    objectRepr: entry.objectRepr,
    actionFlag: entry.actionFlag,
    changeMessage: (entry.changeMessage ?? null) as AdminChangeMessage | null,
  }))
}

/** Inserts history entries. Failures are logged, never thrown: history must not break a write. */
export async function logAdminEntries(db: AdminDatabase, entries: AdminLogInput[]): Promise<void> {
  if (!entries.length) return
  try {
    await db.insert(adminLogEntry).values(entries.map(e => ({
      userId: e.userId,
      model: e.model,
      objectId: String(e.objectId),
      objectRepr: e.objectRepr.length > REPR_LIMIT ? `${e.objectRepr.slice(0, REPR_LIMIT - 1)}…` : e.objectRepr,
      actionFlag: e.actionFlag,
      changeMessage: e.changeMessage ?? null,
    })))
  }
  catch (error) {
    getLogger('admin').withError(error).error('Could not write admin history')
  }
}
