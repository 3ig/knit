/** Shared types for the model layer. */
import type { InferInsertModel, InferSelectModel, SQL, TablesRelationalConfig } from 'drizzle-orm'
import type { PgDatabase, PgQueryResultHKT, PgTable } from 'drizzle-orm/pg-core'
import type { ModelActor, ModelPolicy } from './policy'

/**
 * Anything with the pg-core query API: `useDB()`, a CLI database, or a transaction (`tx`).
 * Signal handlers receive the transaction the write runs in.
 */
export type ModelDatabase = PgDatabase<PgQueryResultHKT, Record<string, unknown>, TablesRelationalConfig>

/** A selected row. */
export type Row<T extends PgTable> = InferSelectModel<T>
/** Values accepted by an insert. */
export type NewRow<T extends PgTable> = InferInsertModel<T>
/** Field (JS property) names of a table. */
export type FieldKey<T extends PgTable> = Extract<keyof Row<T>, string>
/** Primary-key value. */
export type PrimaryKeyValue = string | number | bigint

/**
 * Filter: an SQL expression, a callback receiving the table's columns, or a
 * `{ field: value }` object (`null` -> IS NULL, array -> IN (…)), combined with AND.
 */
export type WhereInput<T extends PgTable>
  = | SQL
    | ((columns: T['_']['columns']) => SQL | undefined)
    | { [K in FieldKey<T>]?: Row<T>[K] | null | readonly NonNullable<Row<T>[K]>[] }

/** `'title'` ascending, `'-createdAt'` descending, or any SQL order expression. */
export type OrderInput<T extends PgTable> = FieldKey<T> | `-${FieldKey<T>}` | SQL

/** Query options for `find`, `filter`, `first` and `paginate`. */
export interface FindOptions<T extends PgTable> {
  /** Rows to match. Omitted: every row. */
  where?: WhereInput<T>
  /** Sort order, one entry or several. Defaults to the model's `ordering` meta. */
  orderBy?: OrderInput<T> | readonly OrderInput<T>[]
  /** Most rows to return. Omitted: no limit. */
  limit?: number
  /** Rows to skip before the first one returned. */
  offset?: number
  /**
   * Full-text search (the model's `search` vector): only rows matching this text, as a web search
   * box reads it (`"exact phrase"`, `-word`, `or`). Without `orderBy`, best matches come first.
   * Needs `defineModelMeta(table, { search })`.
   */
  search?: string
}

/** Page selection for `paginate`. */
export interface PaginateOptions {
  /**
   * 1-based page number. Values below 1 become 1.
   * @default 1
   */
  page?: number
  /** Items per page (1–1000). Default: the model's `perPage` meta, else 25. */
  perPage?: number
}

/** One page of results, returned by `paginate`. */
export interface Page<TItem> {
  /** The rows on this page. */
  items: TItem[]
  /** Rows matching the query, across every page. */
  total: number
  /** This page's number (1-based). */
  page: number
  /** Page size used. */
  perPage: number
  /** Number of pages (at least 1, even with no rows). */
  pages: number
}

/**
 * Page selection for `paginateCursor`.
 * @experimental
 */
export interface CursorPaginateOptions {
  /** The `next` cursor of the page before; omit for the first page. */
  after?: string | null | undefined
  /** Items per page (1–1000). Default: the model's `perPage` meta, else 25. */
  perPage?: number
}

/**
 * One page of a cursor list, returned by `paginateCursor`. There is no total: nothing is counted.
 * @experimental
 */
export interface CursorPage<TItem> {
  /** The rows on this page. */
  items: TItem[]
  /** Pass as `after` for the next page; `null` on the last page. */
  next: string | null
  /** Page size used. */
  perPage: number
}

/** Options for `create`, `update` and their `FromInput` variants. */
export interface WriteOptions {
  /**
   * Only these fields may be written; any other key in the payload is dropped before
   * validation (the admin passes its writable fields, excluding readonly/excluded ones).
   */
  fields?: readonly string[]
}

/** A value, or a promise of one. */
export type MaybePromise<T> = T | Promise<T>

/**
 * A field validator. Return an error message, or nothing when the
 * value is valid. Throwing a `ValidationError` also works.
 */
export type FieldValidator<T extends PgTable, K extends FieldKey<T>> = (
  value: Row<T>[K] | undefined,
  row: Partial<Row<T>>,
  /** `db`: the write's transaction. Query with it (or `useModel(…)` without `{ db }`, which joins it), never the root database. */
  info: { db: ModelDatabase },
) => MaybePromise<string | undefined | void>

/** The second argument of a model's `clean()` hook. */
export interface CleanContext<T extends PgTable> {
  /** `true` on create, `false` on update. */
  created: boolean
  /** The stored row, on update. */
  existing?: Row<T>
  /** The transaction the write runs in. Use it for any query `clean()` makes. */
  db: ModelDatabase
}

/**
 * Model options for one table, passed to `defineModelMeta`: names, default ordering and page
 * size, field validators and a model-wide `clean()` hook.
 */
export interface ModelMeta<T extends PgTable> {
  /**
   * Human-readable singular name, also the label in the admin and resources.
   * Default: the table name without its app prefix (`blog_post` -> `post`).
   */
  verboseName?: string
  /** Human-readable plural name. Default: `verboseName + 's'`. */
  verboseNamePlural?: string
  /** Default order for `find`/`paginate`, the admin list and resources, e.g. `['-createdAt']`. */
  ordering?: readonly (FieldKey<T> | `-${FieldKey<T>}`)[]
  /**
   * Text fields the admin search box and a resource's `?q=` match. The admin and resources use the
   * ones they show; their own `searchFields` replaces the list (`[]` turns the search off).
   */
  searchFields?: readonly FieldKey<T>[]
  /** Default page size for `paginate`. */
  perPage?: number
  /** Per-field validators, run on create (every listed field) and update (changed fields). */
  validators?: { [K in FieldKey<T>]?: readonly FieldValidator<T, K>[] }
  /**
   * Model-wide validation, run after field validation on every
   * create/update. On update, `row` is the stored row merged with the changes. Throw a
   * `ValidationError` to reject, mutate `row` or return changes to normalise values.
   */
  clean?: (row: Partial<Row<T>>, context: CleanContext<T>) => MaybePromise<Partial<NewRow<T>> | undefined | void>
  /**
   * Row-level permissions: which rows a user may see, change, delete or create. Respected by the
   * admin, resources and realtime broadcasts, and by `useModel(table).as(actor)`. See docs/permissions.md.
   */
  policy?: ModelPolicy<T>
  /**
   * Soft delete: the field (a nullable timestamp, see `softDeleteColumn()`) that `delete()` sets
   * instead of removing the row. Reads skip rows where it is set (`withDeleted()` / `onlyDeleted()`
   * include them), `restore(id)` clears it, and `hardDelete(id)` removes the row for good. See
   * docs/models.md#soft-delete.
   */
  softDelete?: FieldKey<T>
  /**
   * Change history: every create, update, delete and restore made through `useModel` is recorded in
   * `knit_history`, field by field, inside the write's transaction. `exclude` lists fields never
   * recorded. Secret-looking fields (and secret-looking keys inside JSON values) are recorded as
   * changed without their values; file fields keep only their storage key. Read it with
   * `useModel(table).history(id)`.
   *
   * `hardDelete()` records who removed the row and when, without its field values, and deletes the
   * row's earlier entries (they hold its values); `purgeOnHardDelete: false` keeps them.
   */
  history?: boolean | {
    exclude?: readonly FieldKey<T>[]
    /**
     * Whether `hardDelete()` also deletes the row's earlier history entries.
     * @default true
     */
    purgeOnHardDelete?: boolean
  }
  /**
   * Full-text search: the field holding the search vector (see `searchVector()`). Enables
   * `useModel(table).search(q)`, `find({ search })`, and ranked `?q=` searches in the admin and resources.
   */
  search?: FieldKey<T>
}

/** A table's `ModelMeta` with the names filled in from their defaults; see `getModelMeta`. */
export interface ResolvedModelMeta<T extends PgTable> extends ModelMeta<T> {
  verboseName: string
  verboseNamePlural: string
}

/** What a `preSave` receiver gets. */
export interface PreSaveArgs<T extends PgTable> {
  /** The table being written. */
  table: T
  /** The values about to be written. Handlers may modify them. */
  instance: Partial<Row<T>>
  /** `true` on create, `false` on update. */
  created: boolean
  /** The stored row, on update. */
  existing?: Row<T>
  /** The transaction the write runs in. Use it for any query the receiver makes. */
  db: ModelDatabase
  /**
   * Who is writing: the service's actor (`useModel(table).as(actor)`), else the signed-in user of
   * the current request, else `null` (a task, a command, a seed).
   */
  actor: ModelActor | null
}

/** What a `postSave` receiver gets. */
export interface PostSaveArgs<T extends PgTable> {
  /** The table that was written. */
  table: T
  /** The row as stored (returned by the database). */
  instance: Row<T>
  /** `true` on create, `false` on update. */
  created: boolean
  /** The row as it was before the update (`undefined` on create). */
  existing?: Row<T>
  /** `true` when the write was `restore(id)` of a soft-deleted row. */
  restored?: boolean
  /** The transaction the write runs in, still open. Use it for any query the receiver makes. */
  db: ModelDatabase
  /** Who is writing (see `PreSaveArgs.actor`). */
  actor: ModelActor | null
}

/** What a `preDelete` or `postDelete` receiver gets. */
export interface DeleteArgs<T extends PgTable> {
  /** The table the row belongs to. */
  table: T
  /**
   * The row being deleted, as it was stored. For a soft delete, `postDelete` gets the row with its
   * soft-delete field set.
   */
  instance: Row<T>
  /** `true` when the row is moved to the trash (soft delete) instead of being removed. */
  soft: boolean
  /** The transaction the delete runs in. Use it for any query the receiver makes. */
  db: ModelDatabase
  /** Who is deleting (see `PreSaveArgs.actor`). */
  actor: ModelActor | null
}

/** The argument type of each signal's receivers, by signal name. */
export interface SignalArgsMap<T extends PgTable> {
  /** Arguments of `preSave` receivers. */
  preSave: PreSaveArgs<T>
  /**
   * Arguments of `postSave` receivers.
   */
  postSave: PostSaveArgs<T>
  /** Arguments of `preDelete` receivers. */
  preDelete: DeleteArgs<T>
  /** Arguments of `postDelete` receivers. */
  postDelete: DeleteArgs<T>
}

/**
 * What a change-history entry records: `create`, `update`, `delete`, `soft_delete` or `restore`.
 * @experimental
 */
export type HistoryAction = 'create' | 'update' | 'delete' | 'soft_delete' | 'restore'

/**
 * One change-history entry, as `useModel(table).history(id)` returns it.
 * @experimental
 */
export interface HistoryEntry {
  /** Entry id. */
  id: number
  /** When the write committed its transaction's work. */
  time: Date
  /** The SQL table name. */
  table: string
  /** The row's primary key, as text. */
  objectId: string
  /** What happened. */
  action: HistoryAction
  /**
   * Who did it, or `null` (a task, a command, a deleted user, an actor that is not a user). While an
   * admin impersonates someone, this is the admin; see `impersonatedUserId`.
   */
  userId: string | null
  /** Set when the write was made while impersonating: the user the admin (`userId`) was signed in as. */
  impersonatedUserId?: string
  /** The actor's id when it is not a row of `auth_user` (a service actor); `userId` is then `null`. */
  actorId?: string
  /**
   * The changed fields as `{ field: [before, after] }` (JSON values: dates as ISO strings). A create
   * has `null` befores, a delete `null` afters, a hard delete of a soft-delete model no fields at all.
   * Redacted values are `'[redacted]'`.
   */
  changes: Record<string, [unknown, unknown]>
  /** The request that made the change (`x-request-id`), when there was one. */
  requestId: string | null
}

/** A model signal name: `preSave`, `postSave`, `preDelete` or `postDelete`. */
export type SignalName = keyof SignalArgsMap<PgTable>

/** A signal receiver for table `T` and signal `N`. It may be async; throwing rolls the write back. */
export type SignalHandler<T extends PgTable, N extends SignalName> = (args: SignalArgsMap<T>[N]) => MaybePromise<void>
