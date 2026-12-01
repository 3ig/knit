/** Shared types for the model layer. */
import type { InferInsertModel, InferSelectModel, SQL, TablesRelationalConfig } from 'drizzle-orm'
import type { PgDatabase, PgQueryResultHKT, PgTable } from 'drizzle-orm/pg-core'
import type { ModelPolicy } from './policy'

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
export type WhereInput<T extends PgTable> =
  | SQL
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
  /** Human-readable singular name. Default: the table name without its app prefix (`blog_post` -> `post`). */
  verboseName?: string
  /** Human-readable plural name. Default: `verboseName + 's'`. */
  verboseNamePlural?: string
  /** Default order for `find`/`paginate`, e.g. `['-createdAt']`. */
  ordering?: readonly (FieldKey<T> | `-${FieldKey<T>}`)[]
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
}

/** What a `postSave` receiver gets. */
export interface PostSaveArgs<T extends PgTable> {
  /** The table that was written. */
  table: T
  /** The row as stored (returned by the database). */
  instance: Row<T>
  /** `true` on create, `false` on update. */
  created: boolean
  /** The transaction the write runs in, still open. Use it for any query the receiver makes. */
  db: ModelDatabase
}

/** What a `preDelete` or `postDelete` receiver gets. */
export interface DeleteArgs<T extends PgTable> {
  /** The table the row belongs to. */
  table: T
  /** The row being deleted, as it was stored. */
  instance: Row<T>
  /** The transaction the delete runs in. Use it for any query the receiver makes. */
  db: ModelDatabase
}

/** The argument type of each signal's receivers, by signal name. */
export interface SignalArgsMap<T extends PgTable> {
  /** Arguments of `preSave` receivers. */
  preSave: PreSaveArgs<T>
  /** Arguments of `postSave` receivers. */
  postSave: PostSaveArgs<T>
  /** Arguments of `preDelete` receivers. */
  preDelete: DeleteArgs<T>
  /** Arguments of `postDelete` receivers. */
  postDelete: DeleteArgs<T>
}

/** A model signal name: `preSave`, `postSave`, `preDelete` or `postDelete`. */
export type SignalName = keyof SignalArgsMap<PgTable>

/** A signal receiver for table `T` and signal `N`. It may be async; throwing rolls the write back. */
export type SignalHandler<T extends PgTable, N extends SignalName> = (args: SignalArgsMap<T>[N]) => MaybePromise<void>
