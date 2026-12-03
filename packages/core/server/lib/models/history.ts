/**
 * Change history (`defineModelMeta(table, { history: true })`): signal receivers that record every
 * `useModel` create, update, delete and restore in `knit_history`, field by field, inside the write's
 * transaction (a rolled-back write leaves no entry).
 */
import { and, desc, eq, getTableName, lt, sql, type SQL } from 'drizzle-orm'
import type { PgColumn, PgTable } from 'drizzle-orm/pg-core'
import { knitHistory, user } from '../../database/schema'
import { isFileColumn } from '../../../shared/files'
import { searchVectorInfo } from './columns'
import { modelRegistry, getModelMeta } from './registry'
import { signals } from './signals'
import { columnsOf, primaryKeyOf } from './table'
import { modelRequestContext } from './context'
import type { ModelActor } from './policy'
import type { HistoryAction, HistoryEntry, ModelDatabase, ModelMeta } from './types'

/** @internal What a redacted value is recorded as. */
export const REDACTED = '[redacted]'

/**
 * @internal
 * The key in a stored entry's `changes` that holds facts about the writer instead of a field: the
 * impersonated user, or the id of an actor that is not a user. It keeps the `[before, after]` shape
 * (`[null, { impersonating?, actor? }]`), and `readHistory` lifts it out into `impersonatedUserId` /
 * `actorId`, so `changes` only ever names fields. (`knit_history` has no column for it.)
 */
export const HISTORY_META_KEY = '$meta'

interface HistoryMeta {
  /** The user an admin was signed in as (impersonating) when writing. */
  impersonating?: string
  /** The id of an actor that is not a row of `auth_user`. */
  actor?: string
}

/** Field names (and keys inside JSON values) whose values are never recorded (only that they changed). */
const SECRET_FIELD = /pass(word|wd|phrase)?$|password|secret|token|api_?key|private_?key|hash|salt|otp|credential/i

type AnyRow = Record<string, unknown>

interface HistoryConfig {
  keepDays: number
}

const CONFIG_KEY = Symbol.for('knit.models.historyConfig')

function config(): HistoryConfig {
  const g = globalThis as typeof globalThis & { [CONFIG_KEY]?: HistoryConfig }
  return (g[CONFIG_KEY] ??= { keepDays: 0 })
}

/**
 * Sets how long change history is kept (`knit.history.keepDays`; 0 keeps it forever). The server and
 * `manage` set it from the settings.
 * @internal
 */
export function configureHistory(options: Partial<HistoryConfig>): void {
  Object.assign(config(), options)
}

/** The history settings in effect. @internal */
export function historySettings(): Readonly<HistoryConfig> {
  return config()
}

function historyOptions(table: PgTable): { exclude: Set<string>, purgeOnHardDelete: boolean } | undefined {
  const option = (getModelMeta(table) as ModelMeta<PgTable>).history
  if (!option) return undefined
  return {
    exclude: new Set(option === true ? [] : (option.exclude ?? []) as readonly string[]),
    purgeOnHardDelete: option === true || option.purgeOnHardDelete !== false,
  }
}

/** A value as JSON: dates as ISO strings, bigints as text. */
function jsonValue(value: unknown): unknown {
  if (value === undefined) return null
  if (value instanceof Date) return value.toISOString()
  if (typeof value === 'bigint') return value.toString()
  return value
}

/** Columns whose values are recorded: not excluded, not generated or maintained by the database or `$onUpdate`. */
function recordedColumns(table: PgTable, exclude: ReadonlySet<string>): [string, PgColumn][] {
  return Object.entries(columnsOf(table)).filter(([key, column]) => {
    if (exclude.has(key)) return false
    if (column.generated || searchVectorInfo(column)) return false
    if ((column as PgColumn & { onUpdateFn?: unknown }).onUpdateFn) return false
    return true
  })
}

/** Nesting beyond this is recorded as redacted rather than walked. */
const MAX_JSON_DEPTH = 40

/**
 * A JSON value (a `json`/`jsonb` column, an array) as history keeps it: the value of every
 * secret-looking key is redacted, at any depth, by the same name pattern as field names.
 */
function redactJson(value: unknown, depth = 0): unknown {
  if (value === null || typeof value !== 'object' || value instanceof Date) return jsonValue(value)
  if (depth >= MAX_JSON_DEPTH) return REDACTED
  if (Array.isArray(value)) return value.map(item => redactJson(item, depth + 1))
  return Object.fromEntries(Object.entries(value as AnyRow).map(([key, item]) => [
    key,
    item !== null && item !== undefined && SECRET_FIELD.test(key) ? REDACTED : redactJson(item, depth + 1),
  ]))
}

/** The value as history keeps it: secrets redacted (inside JSON values too), files reduced to their storage key. */
function recordedValue(key: string, column: PgColumn, value: unknown): unknown {
  if (value === null || value === undefined) return null
  if (SECRET_FIELD.test(key) || SECRET_FIELD.test(column.name)) return REDACTED
  if (isFileColumn(column)) {
    const stored = value as { key?: unknown }
    return typeof stored === 'object' && typeof stored.key === 'string' ? { key: stored.key } : REDACTED
  }
  return redactJson(value)
}

/**
 * The field keys a model's history can hold values for (not excluded from history, not generated).
 * The admin uses it to tell whether a model's entries may name a field it hides.
 * @internal
 */
export function historyFieldKeys(table: PgTable): string[] {
  const options = historyOptions(table)
  return recordedColumns(table, options?.exclude ?? new Set()).map(([key]) => key)
}

function sameJson(a: unknown, b: unknown): boolean {
  return JSON.stringify(jsonValue(a)) === JSON.stringify(jsonValue(b))
}

/**
 * @internal
 * `{ field: [before, after] }` for the recorded columns that differ between `before` and `after`
 * (`undefined` on either side: a create or a delete, every field with a value).
 */
export function historyChanges(table: PgTable, before: AnyRow | undefined, after: AnyRow | undefined, exclude: ReadonlySet<string> = new Set()): Record<string, [unknown, unknown]> {
  const changes: Record<string, [unknown, unknown]> = {}
  for (const [key, column] of recordedColumns(table, exclude)) {
    const old = before?.[key]
    const next = after?.[key]
    if (before && after && sameJson(old, next)) continue
    if (!before && (next === null || next === undefined)) continue
    if (!after && (old === null || old === undefined)) continue
    changes[key] = [before ? recordedValue(key, column, old) : null, after ? recordedValue(key, column, next) : null]
  }
  return changes
}

const withMeta = (changes: Record<string, [unknown, unknown]>, meta: HistoryMeta): Record<string, [unknown, unknown]> =>
  (Object.keys(meta).length ? { ...changes, [HISTORY_META_KEY]: [null, meta] } : changes)

async function record(db: ModelDatabase, table: PgTable, row: AnyRow, action: HistoryAction, changes: Record<string, [unknown, unknown]>, actor: ModelActor | null): Promise<void> {
  const { key } = primaryKeyOf(table)
  const context = modelRequestContext()
  let userId = actor?.user?.id ?? null
  const meta: HistoryMeta = {}
  // An admin impersonating a user: the write is the admin's. The session's user (whose policy the
  // write was checked against) is kept as the impersonated one.
  const impersonator = context?.impersonatedBy
  if (impersonator && userId !== null && userId === context?.actor?.user?.id && impersonator !== userId) {
    meta.impersonating = userId
    userId = impersonator
  }
  const values = {
    table: getTableName(table),
    objectId: String(row[key]),
    action,
    requestId: context?.requestId ?? null,
  }
  if (userId === null) {
    await db.insert(knitHistory).values({ ...values, userId: null, changes: withMeta(changes, meta) })
    return
  }
  // `user_id` references `auth_user`: an actor that is not a user there (a synthetic service actor,
  // a user deleted in this transaction) would fail the insert and, with it, the write being
  // recorded. One statement decides it: such an entry gets no user, and the id is kept as `actor`.
  const known = sql`exists (select 1 from ${user} where ${user.id} = ${userId})`
  const unknownMeta = JSON.stringify({ [HISTORY_META_KEY]: [null, { ...meta, actor: userId }] })
  await db.insert(knitHistory).values({
    ...values,
    userId: sql`case when ${known} then ${userId}::text else null end`,
    changes: sql`${JSON.stringify(withMeta(changes, meta))}::jsonb || case when ${known} then '{}'::jsonb else ${unknownMeta}::jsonb end`,
  })
}

const connected = new WeakSet<PgTable>()

/**
 * Connects the history receivers for `table` once, when its meta asks for history. Called whenever
 * a meta is defined and when `useModel(table)` is created; receivers check the meta on every write,
 * so turning history off later stops recording.
 * @internal
 */
export function ensureHistoryReceivers(table: PgTable): void {
  if (connected.has(table) || !historyOptions(table)) return
  connected.add(table)
  signals.postSave.connect(table, async ({ instance, created, existing, restored, db, actor }) => {
    const options = historyOptions(table)
    if (!options) return
    const row = instance as AnyRow
    if (created) return record(db, table, row, 'create', historyChanges(table, undefined, row, options.exclude), actor)
    const changes = historyChanges(table, existing as AnyRow | undefined, row, options.exclude)
    if (!restored && !Object.keys(changes).length) return
    return record(db, table, row, restored ? 'restore' : 'update', changes, actor)
  })
  // A soft delete records the trash stamp. A hard delete (`hardDelete()` on a soft-delete model) is how
  // data is removed for good: it records who and when, without the row's values, and deletes the
  // row's earlier entries (which hold them) unless `purgeOnHardDelete: false`. A delete on a model
  // without soft delete records the row as it was (every field's last value).
  signals.postDelete.connect(table, async ({ instance, soft, db, actor }) => {
    const options = historyOptions(table)
    if (!options) return
    const row = instance as AnyRow
    const deleted = getModelMeta(table).softDelete as string | undefined
    if (soft) {
      const before = deleted ? { ...row, [deleted]: null } : row
      return record(db, table, row, 'soft_delete', historyChanges(table, before, row, options.exclude), actor)
    }
    if (deleted) {
      if (options.purgeOnHardDelete) await purgeHistory(db, table, String(row[primaryKeyOf(table).key]))
      return record(db, table, row, 'delete', {}, actor)
    }
    return record(db, table, row, 'delete', historyChanges(table, row, undefined, options.exclude), actor)
  })
}

// Every meta defined from now on connects its receivers (useModel() connects them too, for metas
// defined before this module loaded).
modelRegistry().metaListeners.add(ensureHistoryReceivers)

/** Reads history entries for one row of `table`, newest first. @internal */
export async function readHistory(db: ModelDatabase, table: PgTable, objectId: string | number | bigint, limit = 200): Promise<HistoryEntry[]> {
  return readHistoryWhere(db, and(eq(knitHistory.table, getTableName(table)), eq(knitHistory.objectId, String(objectId))), limit)
}

/** Reads history entries matching `where`, newest first. @internal */
export async function readHistoryWhere(db: ModelDatabase, where: SQL | undefined, limit = 200): Promise<HistoryEntry[]> {
  const rows = await db.select().from(knitHistory).where(where).orderBy(desc(knitHistory.time), desc(knitHistory.id)).limit(limit)
  return rows.map((row) => {
    const { [HISTORY_META_KEY]: stored, ...changes } = row.changes
    const meta = (Array.isArray(stored) && stored[1] !== null && typeof stored[1] === 'object' ? stored[1] : {}) as HistoryMeta
    return {
      id: row.id,
      time: row.time,
      table: row.table,
      objectId: row.objectId,
      action: row.action,
      userId: row.userId,
      ...(typeof meta.impersonating === 'string' ? { impersonatedUserId: meta.impersonating } : {}),
      ...(typeof meta.actor === 'string' ? { actorId: meta.actor } : {}),
      changes,
      requestId: row.requestId,
    }
  })
}

/**
 * Deletes every history entry of one row of `table` and returns how many: for an erasure request on
 * a model without soft delete (`hardDelete()` does it by itself). Inside a model write, pass the
 * write's `db`.
 * @example
 * await atomic(useDB(), async (tx) => {
 *   await useModel(tables.customer, { db: tx }).delete(id)
 *   await purgeHistory(tx, tables.customer, id)
 * })
 * @experimental
 */
export async function purgeHistory(db: ModelDatabase, table: PgTable, objectId: string | number | bigint): Promise<number> {
  const deleted = await db.delete(knitHistory)
    .where(and(eq(knitHistory.table, getTableName(table)), eq(knitHistory.objectId, String(objectId))))
    .returning({ id: knitHistory.id })
  return deleted.length
}

/**
 * Deletes history entries older than `keepDays` days (`knit.history.keepDays` by default). Returns
 * how many were deleted; 0 days keeps everything.
 * @experimental
 */
export async function pruneHistory(db: ModelDatabase, keepDays: number = config().keepDays): Promise<number> {
  if (!keepDays || keepDays < 0) return 0
  const before = new Date(Date.now() - keepDays * 86_400_000)
  const deleted = await db.delete(knitHistory).where(lt(knitHistory.time, before)).returning({ id: knitHistory.id })
  return deleted.length
}
