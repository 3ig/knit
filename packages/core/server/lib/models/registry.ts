/**
 * Model metadata, signal receivers and the default database, kept on `globalThis` so that
 * every copy of this module (Nitro bundle, CLI, a layer importing `@knit-framework/core/models`)
 * shares one registry.
 */
import type { PgTable } from 'drizzle-orm/pg-core'
import { modelNameOf } from './table'
import type { ModelDatabase, ModelMeta, ResolvedModelMeta, SignalHandler, SignalName } from './types'
import { knitError } from '../../../shared/errors'
import { ambientTransaction } from './transaction'

interface ModelRegistry {
  metas: WeakMap<PgTable, ModelMeta<PgTable>>
  receivers: Record<SignalName, WeakMap<PgTable, Set<SignalHandler<PgTable, SignalName>>>>
  defaultDb?: ModelDatabase | (() => ModelDatabase) | undefined
}

const KEY = Symbol.for('knit.models.registry')

/** @internal The shared registry of model metas, signal receivers and the default database. */
export function modelRegistry(): ModelRegistry {
  const store = globalThis as typeof globalThis & { [KEY]?: ModelRegistry }
  store[KEY] ??= {
    metas: new WeakMap(),
    receivers: { preSave: new WeakMap(), postSave: new WeakMap(), preDelete: new WeakMap(), postDelete: new WeakMap() },
  }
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
  metas.set(table, merged)
  return merged as unknown as ModelMeta<T>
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
