/** Shared types for the model layer. */
import type { InferInsertModel, InferSelectModel, SQL, TablesRelationalConfig } from 'drizzle-orm'
import type { PgDatabase, PgQueryResultHKT, PgTable } from 'drizzle-orm/pg-core'

/**
 * Anything with the pg-core query API: `useDB()`, a CLI database, or a transaction (`tx`).
 * Signal handlers receive the transaction the write runs in.
 */
export type ModelDatabase = PgDatabase<PgQueryResultHKT, Record<string, unknown>, TablesRelationalConfig>

/** A selected row (Django: a model instance). */
export type Row<T extends PgTable> = InferSelectModel<T>
/** Values accepted by an insert. */
export type NewRow<T extends PgTable> = InferInsertModel<T>
/** Field (JS property) names of a table. */
export type FieldKey<T extends PgTable> = Extract<keyof Row<T>, string>
/** Primary-key value. */
export type PrimaryKeyValue = string | number | bigint

/**
 * Filter: an SQL expression, a callback receiving the table's columns, or a Django-style
 * `{ field: value }` object (`null` -> IS NULL, array -> IN (…)), combined with AND.
 */
export type WhereInput<T extends PgTable> =
  | SQL
  | ((columns: T['_']['columns']) => SQL | undefined)
  | { [K in FieldKey<T>]?: Row<T>[K] | null | readonly NonNullable<Row<T>[K]>[] }

/** `'title'` ascending, `'-createdAt'` descending, or any SQL order expression. */
export type OrderInput<T extends PgTable> = FieldKey<T> | `-${FieldKey<T>}` | SQL

export interface FindOptions<T extends PgTable> {
  where?: WhereInput<T>
  /** Defaults to the model's `ordering` meta. */
  orderBy?: OrderInput<T> | readonly OrderInput<T>[]
  limit?: number
  offset?: number
}

export interface PaginateOptions {
  /** 1-based page number. Default 1. */
  page?: number
  /** Items per page (1–1000). Default: the model's `perPage` meta, else 25. */
  perPage?: number
}

export interface Page<TItem> {
  items: TItem[]
  total: number
  page: number
  perPage: number
  pages: number
}

export interface WriteOptions {
  /**
   * Only these fields may be written; any other key in the payload is dropped before
   * validation (the admin passes its writable fields, excluding readonly/excluded ones).
   */
  fields?: readonly string[]
}

type MaybePromise<T> = T | Promise<T>

/**
 * A field validator (Django: `validators=[…]`). Return an error message, or nothing when the
 * value is valid. Throwing a `ValidationError` also works.
 */
export type FieldValidator<T extends PgTable, K extends FieldKey<T>> = (
  value: Row<T>[K] | undefined,
  row: Partial<Row<T>>,
) => MaybePromise<string | undefined | void>

export interface CleanContext<T extends PgTable> {
  created: boolean
  /** The stored row, on update. */
  existing?: Row<T>
  db: ModelDatabase
}

export interface ModelMeta<T extends PgTable> {
  /** Django: `verbose_name`. Default: the table name without its app prefix (`blog_post` -> `post`). */
  verboseName?: string
  /** Django: `verbose_name_plural`. Default: `verboseName + 's'`. */
  verboseNamePlural?: string
  /** Default order for `find`/`paginate`, e.g. `['-createdAt']`. */
  ordering?: readonly (FieldKey<T> | `-${FieldKey<T>}`)[]
  /** Default page size for `paginate`. */
  perPage?: number
  /** Per-field validators, run on create (every listed field) and update (changed fields). */
  validators?: { [K in FieldKey<T>]?: readonly FieldValidator<T, K>[] }
  /**
   * Model-wide validation (Django: `Model.clean()`), run after field validation on every
   * create/update. On update, `row` is the stored row merged with the changes. Throw a
   * `ValidationError` to reject, mutate `row` or return changes to normalise values.
   */
  clean?: (row: Partial<Row<T>>, context: CleanContext<T>) => MaybePromise<Partial<NewRow<T>> | undefined | void>
}

export interface ResolvedModelMeta<T extends PgTable> extends ModelMeta<T> {
  verboseName: string
  verboseNamePlural: string
}

export interface PreSaveArgs<T extends PgTable> {
  table: T
  /** The values about to be written. Handlers may modify them (Django `pre_save`). */
  instance: Partial<Row<T>>
  created: boolean
  /** The stored row, on update. */
  existing?: Row<T>
  db: ModelDatabase
}

export interface PostSaveArgs<T extends PgTable> {
  table: T
  /** The row as stored (returned by the database). */
  instance: Row<T>
  created: boolean
  db: ModelDatabase
}

export interface DeleteArgs<T extends PgTable> {
  table: T
  instance: Row<T>
  db: ModelDatabase
}

export interface SignalArgsMap<T extends PgTable> {
  preSave: PreSaveArgs<T>
  postSave: PostSaveArgs<T>
  preDelete: DeleteArgs<T>
  postDelete: DeleteArgs<T>
}

export type SignalName = keyof SignalArgsMap<PgTable>

export type SignalHandler<T extends PgTable, N extends SignalName> = (args: SignalArgsMap<T>[N]) => MaybePromise<void>
