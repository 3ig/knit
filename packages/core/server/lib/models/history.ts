/**
 * Change history (`defineModelMeta(table, { history: true })`): signal receivers that record every
 * `useModel` create, update, delete and restore in `knit_history`, field by field, inside the write's
 * transaction (a rolled-back write leaves no entry).
 */
import { and, desc, eq, getTableName, lt, type SQL } from 'drizzle-orm'
import type { PgColumn, PgTable } from 'drizzle-orm/pg-core'
import { knitHistory } from '../../database/schema'
import { isFileColumn } from '../../../shared/files'
import { searchVectorInfo } from './columns'
import { modelRegistry, getModelMeta } from './registry'
import { signals } from './signals'
import { columnsOf, primaryKeyOf } from './table'
import { modelRequestContext } from './context'
import type { ModelActor } from './policy'
import type { HistoryAction, HistoryEntry, ModelDatabase, ModelMeta } from './types'

/** What a redacted value is recorded as. */
export const REDACTED = '[redacted]'

/** Field names whose values are never recorded (only that they changed). */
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

function historyOptions(table: PgTable): { exclude: Set<string> } | undefined {
  const option = (getModelMeta(table) as ModelMeta<PgTable>).history
  if (!option) return undefined
  return { exclude: new Set(option === true ? [] : (option.exclude ?? []) as readonly string[]) }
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

/** The value as history keeps it: secrets redacted, files reduced to their storage key. */
function recordedValue(key: string, column: PgColumn, value: unknown): unknown {
  if (value === null || value === undefined) return null
  if (SECRET_FIELD.test(key) || SECRET_FIELD.test(column.name)) return REDACTED
  if (isFileColumn(column)) {
    const stored = value as { key?: unknown }
    return typeof stored === 'object' && typeof stored.key === 'string' ? { key: stored.key } : REDACTED
  }
  return jsonValue(value)
}

function sameJson(a: unknown, b: unknown): boolean {
  return JSON.stringify(jsonValue(a)) === JSON.stringify(jsonValue(b))
}

/**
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

async function record(db: ModelDatabase, table: PgTable, row: AnyRow, action: HistoryAction, changes: Record<string, [unknown, unknown]>, actor: ModelActor | null): Promise<void> {
  const { key } = primaryKeyOf(table)
  const context = modelRequestContext()
  const userId = actor?.user?.id ?? null
  await db.insert(knitHistory).values({
    table: getTableName(table),
    objectId: String(row[key]),
    action,
    userId,
    changes,
    requestId: context?.requestId ?? null,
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
  // A hard delete records the row as it was (every field's last value); a soft delete, the trash stamp.
  signals.postDelete.connect(table, async ({ instance, soft, db, actor }) => {
    const options = historyOptions(table)
    if (!options) return
    const row = instance as AnyRow
    if (soft) {
      const deleted = getModelMeta(table).softDelete as string | undefined
      const before = deleted ? { ...row, [deleted]: null } : row
      return record(db, table, row, 'soft_delete', historyChanges(table, before, row, options.exclude), actor)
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
  return rows.map(row => ({
    id: row.id,
    time: row.time,
    table: row.table,
    objectId: row.objectId,
    action: row.action,
    userId: row.userId,
    changes: row.changes,
    requestId: row.requestId,
  }))
}

/**
 * Deletes history entries older than `keepDays` days (`knit.history.keepDays` by default). Returns
 * how many were deleted; 0 days keeps everything.
 */
export async function pruneHistory(db: ModelDatabase, keepDays: number = config().keepDays): Promise<number> {
  if (!keepDays || keepDays < 0) return 0
  const before = new Date(Date.now() - keepDays * 86_400_000)
  const deleted = await db.delete(knitHistory).where(lt(knitHistory.time, before)).returning({ id: knitHistory.id })
  return deleted.length
}
