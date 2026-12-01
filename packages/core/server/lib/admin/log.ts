/**
 * Admin history writer.
 */
import { and, desc, eq, inArray } from 'drizzle-orm'
import { adminLogEntry, user } from '../../database/schema'
import type { AdminActionFlag, AdminChangeMessage, AdminLogEntry } from '../../../shared/admin'
import { getAdminModel, type AdminDatabase } from './registry'
import { getLogger } from '../logger'

/** One history entry to write with `logAdminEntries`. */
export interface AdminLogInput {
  /** The acting user, or `null` (e.g. a script). */
  userId: string | null
  /** Admin slug of the model. */
  model: string
  /** Primary key of the object. */
  objectId: string | number
  /** How the object is shown in the history; cut to 200 characters. */
  objectRepr: string
  /** What happened: `add`, `change`, `delete` or `action`. */
  actionFlag: AdminActionFlag
  /** Details: changed fields, action name, inline counts. */
  changeMessage?: AdminChangeMessage
}

const REPR_LIMIT = 200

/** Reads history entries, newest first, with user and model labels. */
export async function readAdminLog(
  db: AdminDatabase,
  filter: { model?: string, objectId?: string | number, models?: readonly string[] },
  limit: number,
): Promise<AdminLogEntry[]> {
  // `models`: only entries for these admin slugs (the ones the reader may view); empty means none.
  if (filter.models && !filter.models.length) return []
  const conditions = [
    filter.model ? eq(adminLogEntry.model, filter.model) : undefined,
    filter.models ? inArray(adminLogEntry.model, [...filter.models]) : undefined,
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
