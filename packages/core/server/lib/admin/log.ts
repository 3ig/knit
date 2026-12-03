/**
 * Admin history writer.
 */
import { and, desc, eq, inArray } from 'drizzle-orm'
import { adminLogEntry, user } from '../../database/schema'
import type { PgTable } from 'drizzle-orm/pg-core'
import { getModelMeta, historyFieldKeys, policyApplies, type HistoryEntry, type ModelActor } from '../models'
import type { AdminActionFlag, AdminChangeMessage, AdminLogEntry } from '../../../shared/admin'
import { introspectModel } from './introspect'
import { getAdminModel, type AdminDatabase, type RegisteredAdminModel } from './registry'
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

const HISTORY_FLAGS: Record<HistoryEntry['action'], AdminActionFlag> = {
  create: 'add',
  update: 'change',
  restore: 'change',
  soft_delete: 'delete',
  delete: 'delete',
}

/** How close (ms) a model-history entry and an admin entry must be to describe the same write. */
const SAME_WRITE_MS = 15_000

/**
 * Whether the change history of a row that no longer exists must be withheld from `actor`: the
 * model has a row-level policy that applies to them (not a superuser) and limits which rows they
 * see (`scope` or `view`). Nothing is left to check the row against, and the entries describe it, so
 * the answer is "not found". Models without such a policy, and superusers, keep reading it.
 */
export function deletedRowHistoryHidden(table: PgTable, actor: ModelActor): boolean {
  const policy = getModelMeta(table).policy
  return policyApplies(policy, actor) && Boolean(policy.scope || policy.view)
}

/**
 * Whether the admin shows every field the model's change history can hold a value for. False when
 * the registration hides one (`exclude`): the model's raw history entries then name a field the
 * admin keeps from its users.
 */
export function adminShowsHistoryFields(model: RegisteredAdminModel): boolean {
  const shown = introspectModel(model).columns
  return historyFieldKeys(model.table).every(key => key in shown)
}

/** `changes` without the fields the admin does not show for the model (`fields`: the ones it does). */
export function visibleHistoryChanges(changes: HistoryEntry['changes'], fields: ReadonlySet<string>): HistoryEntry['changes'] {
  return Object.fromEntries(Object.entries(changes).filter(([key]) => fields.has(key)))
}

/**
 * Whether an admin entry and a history entry can be the same write: same user and kind, and fields
 * that agree. While impersonating, the admin's entry names the user acted as and history the admin.
 */
function describesSameWrite(entry: AdminLogEntry, item: HistoryEntry): boolean {
  if (entry.userId !== item.userId && (!item.impersonatedUserId || entry.userId !== item.impersonatedUserId)) return false
  const flag = HISTORY_FLAGS[item.action]
  const m = entry.changeMessage
  if (item.action === 'restore') return entry.actionFlag === 'change' && Boolean(m?.restored)
  if (item.action === 'update') {
    if (entry.actionFlag === 'action') return true
    if (entry.actionFlag !== 'change' || m?.restored) return false
    // The admin lists the fields it was sent; `clean()` may change more. One field in common will do.
    return !m?.fields?.length || m.fields.some(field => field in item.changes)
  }
  if (item.action === 'soft_delete') return flag === entry.actionFlag && !m?.permanent
  return flag === entry.actionFlag
}

/**
 * Merges an object's model change history into its admin history, newest first. A history entry that
 * describes the same write as an admin entry (same user and kind, written within seconds) adds its
 * field-level `changes` to that entry; the others (writes made outside the admin: tasks, the API,
 * your own routes) become entries of their own (`source: 'history'`).
 *
 * `context.fields` are the fields the admin shows for the model (the keys of the introspected
 * model's `columns`): changes to any other field (`exclude`d in the registration) are left out, so
 * the history page shows no more than the change form does. A write made while impersonating is
 * shown as the admin's (the real writer).
 */
export async function mergeModelHistory(
  db: AdminDatabase,
  entries: AdminLogEntry[],
  history: readonly HistoryEntry[],
  context: { model: string, modelLabel: string, objectRepr: string, fields: readonly string[] },
): Promise<AdminLogEntry[]> {
  if (!history.length) return entries
  const fields = new Set(context.fields)
  const merged = entries.map(entry => ({ ...entry }))
  const claimed = new Set<number>()
  const own: HistoryEntry[] = []
  /** Admin entries written while impersonating, and the admin who really wrote them. */
  const impersonated = new Map<AdminLogEntry, string>()
  for (const item of history) {
    const time = item.time.getTime()
    let best: AdminLogEntry | undefined
    for (const entry of merged) {
      if (claimed.has(entry.id) || !describesSameWrite(entry, item)) continue
      const distance = Math.abs(new Date(entry.actionTime).getTime() - time)
      if (distance > SAME_WRITE_MS) continue
      if (!best || distance < Math.abs(new Date(best.actionTime).getTime() - time)) best = entry
    }
    if (best) {
      claimed.add(best.id)
      best.changes = visibleHistoryChanges(item.changes, fields)
      if (item.impersonatedUserId && item.userId && best.userId !== item.userId) impersonated.set(best, item.userId)
    }
    else {
      own.push(item)
    }
  }
  const userIds = [...new Set([...own.map(item => item.userId), ...impersonated.values()].filter((id): id is string => Boolean(id)))]
  const users = userIds.length ? await db.select({ id: user.id, name: user.name, email: user.email }).from(user).where(inArray(user.id, userIds)) : []
  const labels = new Map(users.map(u => [u.id, u.name || u.email]))
  for (const [entry, userId] of impersonated) {
    entry.userId = userId
    entry.userLabel = labels.get(userId) ?? null
  }
  for (const item of own) {
    const changes = visibleHistoryChanges(item.changes, fields)
    merged.push({
      id: item.id,
      actionTime: item.time.toISOString(),
      userId: item.userId,
      userLabel: item.userId ? (labels.get(item.userId) ?? null) : null,
      model: context.model,
      modelLabel: context.modelLabel,
      objectId: item.objectId,
      objectRepr: context.objectRepr,
      actionFlag: HISTORY_FLAGS[item.action],
      changeMessage: {
        fields: Object.keys(changes),
        ...(item.action === 'restore' ? { restored: true as const } : {}),
        ...(item.action === 'soft_delete' ? { trashed: true as const } : {}),
      },
      changes,
      source: 'history',
    })
  }
  return merged.sort((a, b) => new Date(b.actionTime).getTime() - new Date(a.actionTime).getTime())
}
