/**
 * Model metadata, signal receivers and the default database, kept on `globalThis` so that
 * every copy of this module (Nitro bundle, CLI, a layer importing `@knit-framework/core/models`)
 * shares one registry.
 */
import type { PgTable } from 'drizzle-orm/pg-core'
import { columnsOf, modelNameOf } from './table'
import { searchVectorInfo } from './columns'
import type { ModelDatabase, ModelMeta, ResolvedModelMeta, SignalHandler, SignalName } from './types'
import { knitError } from '../../../shared/errors'
import { ambientTransaction } from './transaction'

interface ModelRegistry {
  metas: WeakMap<PgTable, ModelMeta<PgTable>>
  receivers: Record<SignalName, WeakMap<PgTable, Set<SignalHandler<PgTable, SignalName>>>>
  defaultDb?: ModelDatabase | (() => ModelDatabase) | undefined
  /** Called with the table after each `defineModelMeta` (change history connects its receivers). */
  metaListeners: Set<(table: PgTable) => void>
}

const KEY = Symbol.for('knit.models.registry')

/** @internal The shared registry of model metas, signal receivers and the default database. */
export function modelRegistry(): ModelRegistry {
  const store = globalThis as typeof globalThis & { [KEY]?: ModelRegistry }
  store[KEY] ??= {
    metas: new WeakMap(),
    receivers: { preSave: new WeakMap(), postSave: new WeakMap(), preDelete: new WeakMap(), postDelete: new WeakMap() },
    metaListeners: new Set(),
  }
  // A registry created by an older copy of this module has no listeners yet.
  store[KEY].metaListeners ??= new Set()
  return store[KEY]
}

/**
 * Declares model options. Call it once
 * per table, next to the table (e.g. at the bottom of the layer's `server/database/schema.ts`,
 * which both the server and the CLI load). Returns the meta for convenience.
 *
 * @example
 * ```ts
 * defineModelMeta(post, {
 *   ordering: ['-createdAt'],
 *   perPage: 20,
 *   validators: { slug: [v => (v && !/^[a-z0-9-]+$/.test(v) ? 'Lowercase letters, digits and hyphens.' : undefined)] },
 * })
 * ```
 */
export function defineModelMeta<T extends PgTable>(table: T, meta: ModelMeta<T>): ModelMeta<T> {
  // Merged with what is already defined, so two calls (core and a layer, say) don't silently drop
  // each other's options: a later call replaces only the options it sets (`policy: undefined` removes one).
  const metas = modelRegistry().metas
  const merged = { ...metas.get(table), ...meta } as ModelMeta<PgTable>
  checkModelOptions(table, merged)
  metas.set(table, merged)
  for (const listener of modelRegistry().metaListeners) listener(table)
  return merged as unknown as ModelMeta<T>
}

/**
 * The `softDelete` and `search` options must name a column of the right kind (a nullable timestamp,
 * and a `searchVector()` column), `searchFields` and `ordering` existing columns. Throws `KNIT_E1305` otherwise.
 */
function checkModelOptions(table: PgTable, meta: ModelMeta<PgTable>): void {
  const columns = columnsOf(table)
  const name = meta.verboseName ?? modelNameOf(table)
  const fields = Object.keys(columns).join(', ')
  if (meta.softDelete !== undefined) {
    const column = columns[meta.softDelete]
    if (!column) throw knitError('KNIT_E1305', `[knit:models] softDelete of ${name} names "${meta.softDelete}", which is not a column. Fields: ${fields}.`)
    if (!['PgTimestamp', 'PgTimestampString'].includes(column.columnType) || column.notNull) {
      throw knitError('KNIT_E1305', `[knit:models] softDelete of ${name}: "${meta.softDelete}" must be a nullable timestamp column, e.g. \`deletedAt: softDeleteColumn()\`.`)
    }
  }
  for (const key of meta.searchFields ?? []) {
    if (!columns[key]) throw knitError('KNIT_E1305', `[knit:models] searchFields of ${name} names "${key}", which is not a column. Fields: ${fields}.`)
  }
  for (const term of meta.ordering ?? []) {
    const key = String(term).replace(/^-/, '')
    if (!columns[key]) throw knitError('KNIT_E1305', `[knit:models] ordering of ${name} names "${key}", which is not a column. Fields: ${fields}.`)
  }
  if (meta.search !== undefined) {
    const column = columns[meta.search]
    if (!column) throw knitError('KNIT_E1305', `[knit:models] search of ${name} names "${meta.search}", which is not a column. Fields: ${fields}.`)
    if (!searchVectorInfo(column)) {
      throw knitError('KNIT_E1305', `[knit:models] search of ${name}: "${meta.search}" must be a column made with searchVector(), e.g. \`search: searchVector('search', { title: 'A', body: 'B' })\`.`)
    }
  }
}

/** The table's meta with defaults filled in. */
export function getModelMeta<T extends PgTable>(table: T): ResolvedModelMeta<T> {
  const meta = (modelRegistry().metas.get(table) ?? {}) as ModelMeta<T>
  const verboseName = meta.verboseName ?? modelNameOf(table)
  return { ...meta, verboseName, verboseNamePlural: meta.verboseNamePlural ?? `${verboseName}s` }
}

/**
 * Sets the database `useModel(table)` uses when no `{ db }` is passed. The Nitro auto-import
 * always uses `useDB()`; the CLI binds the database it opened. Pass a function to resolve lazily.
 */
export function setModelDatabase(db: ModelDatabase | (() => ModelDatabase) | undefined): void {
  modelRegistry().defaultDb = db
}

/**
 * @internal The database `useModel` uses when no `{ db }` is passed: the transaction of the model
 * write in progress (see `ambientTransaction`), else the bound database; throws when none is bound.
 */
export function resolveModelDatabase(): ModelDatabase {
  const inWrite = ambientTransaction()
  if (inWrite) return inWrite
  const db = modelRegistry().defaultDb
  if (!db) {
    throw knitError('KNIT_E1302', 'useModel(): no database. Pass `{ db }`, or call setModelDatabase(db) first (the server and `manage` do this for you).')
  }
  return typeof db === 'function' ? db() : db
}
