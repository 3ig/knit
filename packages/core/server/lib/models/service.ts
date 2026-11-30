/**
 * The model service (Django: the default manager + `Model.save()` / `delete()` / `full_clean()`).
 *
 *   const posts = useModel(tables.post)
 *   await posts.create({ title: 'Hi', slug: 'hi' })      // validated, signals fired
 *   await posts.paginate({ where: { published: true } }, { page: 2 })
 *
 * Every write runs in a transaction: validation, `clean()`, `preSave`, the statement and
 * `postSave` either all succeed or nothing is written. Receivers can defer work until the commit
 * with `onCommit(db, fn)` (see `transaction.ts`).
 */
import { and, asc, desc, eq, inArray, is, isNull, sql, SQL } from 'drizzle-orm'
import type { PgColumn, PgTable } from 'drizzle-orm/pg-core'
import { constraintToValidationError, DoesNotExistError, MultipleObjectsReturnedError, ValidationError } from './errors'
import { getModelMeta, resolveModelDatabase } from './registry'
import { signals } from './signals'
import { atomic } from './transaction'
import { columnsOf, primaryKeyOf } from './table'
import type {
  FindOptions,
  ModelDatabase,
  ModelMeta,
  NewRow,
  OrderInput,
  Page,
  PaginateOptions,
  PrimaryKeyValue,
  ResolvedModelMeta,
  Row,
  WhereInput,
  WriteOptions,
} from './types'
import { parseWrite, runFieldValidators } from './validation'

export interface UseModelOptions {
  /** Database or transaction to use. Default: the bound database (`useDB()` on the server). */
  db?: ModelDatabase
}

export interface ModelService<T extends PgTable> {
  readonly table: T
  readonly meta: ResolvedModelMeta<T>
  /** JS key of the primary key column. */
  readonly pk: string
  readonly db: ModelDatabase

  /** One row by primary key or filter. Throws `DoesNotExistError` / `MultipleObjectsReturnedError`. */
  get(target: PrimaryKeyValue | WhereInput<T>): Promise<Row<T>>
  /** The first matching row, or `undefined`. */
  first(query?: FindOptions<T>): Promise<Row<T> | undefined>
  /** Matching rows. */
  find(query?: FindOptions<T>): Promise<Row<T>[]>
  /** Alias of `find` (Django: `objects.filter()`). */
  filter(query?: FindOptions<T>): Promise<Row<T>[]>
  count(where?: WhereInput<T>): Promise<number>
  exists(where?: WhereInput<T>): Promise<boolean>
  paginate(query: FindOptions<T> | undefined, options?: PaginateOptions): Promise<Page<Row<T>>>

  /** Validates and inserts a row. Throws `ValidationError` with field-level issues. */
  create(data: NewRow<T>, options?: WriteOptions): Promise<Row<T>>
  /** Like `create`, for untrusted payloads (request bodies, fixtures): strings are coerced. */
  createFromInput(input: unknown, options?: WriteOptions): Promise<Row<T>>
  /** Validates and updates the given fields of one row. Throws `DoesNotExistError` / `ValidationError`. */
  update(id: PrimaryKeyValue, data: Partial<NewRow<T>>, options?: WriteOptions): Promise<Row<T>>
  /** Like `update`, for untrusted payloads. An empty payload is a `ValidationError`. */
  updateFromInput(id: PrimaryKeyValue, input: unknown, options?: WriteOptions): Promise<Row<T>>
  /** Deletes one row and returns it. Throws `DoesNotExistError`. */
  delete(id: PrimaryKeyValue): Promise<Row<T>>
  /** Deletes rows by primary keys or filter, firing delete signals per row. Returns the count. */
  bulkDelete(target: readonly PrimaryKeyValue[] | WhereInput<T>): Promise<number>
}

type AnyRow = Record<string, unknown>

function isPrimaryKeyValue(value: unknown): value is PrimaryKeyValue {
  return typeof value === 'string' || typeof value === 'number' || typeof value === 'bigint'
}

function sameValue(a: unknown, b: unknown): boolean {
  if (a instanceof Date && b instanceof Date) return a.getTime() === b.getTime()
  if (a !== null && b !== null && typeof a === 'object' && typeof b === 'object') {
    return JSON.stringify(a) === JSON.stringify(b)
  }
  return Object.is(a, b)
}

/** Translates a `WhereInput` into SQL. */
export function buildWhere<T extends PgTable>(table: T, where: WhereInput<T> | undefined): SQL | undefined {
  if (where === undefined) return undefined
  if (is(where, SQL)) return where
  if (typeof where === 'function') return where(columnsOf(table) as T['_']['columns'])
  const columns = columnsOf(table)
  const parts: SQL[] = []
  for (const [key, value] of Object.entries(where as AnyRow)) {
    if (value === undefined) continue
    const column = columns[key]
    if (!column) throw new Error(`Unknown field "${key}" in filter for ${getModelMeta(table).verboseName}.`)
    if (value === null) parts.push(isNull(column))
    else if (Array.isArray(value)) parts.push(value.length ? inArray(column, value) : sql`false`)
    else parts.push(eq(column, value))
  }
  return parts.length ? and(...parts) : undefined
}

function buildOrderBy<T extends PgTable>(
  table: T,
  orderBy: FindOptions<T>['orderBy'],
  meta: ModelMeta<T>,
): SQL[] {
  const items: readonly OrderInput<T>[] = orderBy === undefined
    ? (meta.ordering ?? [])
    : (Array.isArray(orderBy) ? orderBy : [orderBy as OrderInput<T>])
  const columns = columnsOf(table)
  return items.map((item) => {
    if (is(item, SQL)) return item
    const descending = item.startsWith('-')
    const key = descending ? item.slice(1) : item
    const column = columns[key]
    if (!column) throw new Error(`Unknown field "${key}" in ordering for ${getModelMeta(table).verboseName}.`)
    return descending ? desc(column) : asc(column)
  })
}

/** Returns the model service for `table` (Django: `Model.objects`). */
export function useModel<T extends PgTable>(table: T, options: UseModelOptions = {}): ModelService<T> {
  const db = options.db ?? resolveModelDatabase()
  const meta = getModelMeta(table)
  const rawMeta = meta as unknown as ModelMeta<PgTable>
  const { key: pkKey, column: pkColumn } = primaryKeyOf(table)
  const columns = columnsOf(table)
  const t: PgTable = table
  const name = meta.verboseName

  const run = async <R>(work: (tx: ModelDatabase) => Promise<R>): Promise<R> => {
    try {
      return await atomic(db, work)
    }
    catch (error) {
      throw constraintToValidationError(error, table) ?? error
    }
  }

  const selectWhere = (executor: ModelDatabase, where: SQL | undefined, limit?: number): Promise<AnyRow[]> => {
    const query = executor.select().from(t).where(where).$dynamic()
    return (limit === undefined ? query : query.limit(limit)) as Promise<AnyRow[]>
  }

  const find = async (query: FindOptions<T> = {}): Promise<Row<T>[]> => {
    let builder = db.select().from(t).where(buildWhere(table, query.where)).$dynamic()
    const order = buildOrderBy(table, query.orderBy, meta)
    if (order.length) builder = builder.orderBy(...order)
    if (query.limit !== undefined) builder = builder.limit(query.limit)
    if (query.offset) builder = builder.offset(query.offset)
    return (await builder) as Row<T>[]
  }

  const count = async (where?: WhereInput<T>): Promise<number> => Number(await db.$count(t, buildWhere(table, where)))

  /** Loads the row being changed and locks it until the transaction ends. */
  const lockRow = async (tx: ModelDatabase, id: PrimaryKeyValue): Promise<AnyRow> => {
    const [row] = await tx.select().from(t).where(eq(pkColumn, id)).for('update') as AnyRow[]
    if (!row) throw new DoesNotExistError(name)
    return row
  }

  const insert = (values: unknown, fields?: readonly string[]): Promise<Row<T>> => {
    // Typed callers are validated too (Django: full_clean() before save()).
    const data = parseWrite(t, 'insert', values, fields)
    return run(async (tx) => {
      const issues = await runFieldValidators(rawMeta, data, Object.keys(rawMeta.validators ?? {}))
      if (issues.length) throw new ValidationError(issues)
      const changes = await rawMeta.clean?.(data, { created: true, db: tx })
      if (changes) Object.assign(data, changes)
      await signals.preSave.send(t, { table: t, instance: data, created: true, db: tx })
      const [row] = await tx.insert(t).values(data).returning() as AnyRow[]
      await signals.postSave.send(t, { table: t, instance: row!, created: true, db: tx })
      return row as Row<T>
    })
  }

  const change = (id: PrimaryKeyValue, values: unknown, fromInput: boolean, fields?: readonly string[]): Promise<Row<T>> => {
    const data = parseWrite(t, 'update', values, fields)
    if (fromInput && Object.keys(data).length === 0) {
      throw new ValidationError([{ path: '', message: 'No editable fields were provided.' }])
    }
    return run(async (tx) => {
      const existing = await lockRow(tx, id)
      const merged: AnyRow = { ...existing, ...data }
      const issues = await runFieldValidators(rawMeta, merged, Object.keys(data))
      if (issues.length) throw new ValidationError(issues)
      const cleaned = await rawMeta.clean?.(merged, { created: false, existing, db: tx })
      if (cleaned) Object.assign(merged, cleaned)
      await signals.preSave.send(t, { table: t, instance: merged, created: false, existing, db: tx })

      const set: AnyRow = {}
      for (const key of Object.keys(merged)) {
        if (!(key in columns)) continue
        if (key in data || !sameValue(merged[key], existing[key])) set[key] = merged[key]
      }
      let row = existing
      if (Object.keys(set).length) {
        const [updated] = await tx.update(t).set(set).where(eq(pkColumn, id)).returning() as AnyRow[]
        row = updated!
      }
      await signals.postSave.send(t, { table: t, instance: row, created: false, db: tx })
      return row as Row<T>
    })
  }

  const service: ModelService<T> = {
    table,
    meta,
    pk: pkKey,
    db,

    async get(target) {
      const where = isPrimaryKeyValue(target) ? eq(pkColumn, target) : buildWhere(table, target)
      const rows = await selectWhere(db, where, 2)
      if (!rows.length) throw new DoesNotExistError(name)
      if (rows.length > 1) throw new MultipleObjectsReturnedError(name)
      return rows[0] as Row<T>
    },

    async first(query = {}) {
      const [row] = await find({ ...query, limit: 1 })
      return row
    },

    find,
    filter: find,
    count,

    async exists(where) {
      const rows = await db.select({ pk: pkColumn as PgColumn }).from(t).where(buildWhere(table, where)).limit(1)
      return rows.length > 0
    },

    async paginate(query = {}, options = {}) {
      const perPage = Math.min(Math.max(Math.trunc(options.perPage ?? meta.perPage ?? 25), 1), 1000)
      const page = Math.max(Math.trunc(options.page ?? 1), 1)
      const [total, items] = await Promise.all([
        count(query.where),
        find({ ...query, limit: perPage, offset: (page - 1) * perPage }),
      ])
      return { items, total, page, perPage, pages: Math.max(1, Math.ceil(total / perPage)) }
    },

    create: (data, options = {}) => insert(data, options.fields),
    createFromInput: (input, options = {}) => insert(input, options.fields),
    update: (id, data, options = {}) => change(id, data, false, options.fields),
    updateFromInput: (id, input, options = {}) => change(id, input, true, options.fields),

    delete(id) {
      return run(async (tx) => {
        const existing = await lockRow(tx, id)
        await signals.preDelete.send(t, { table: t, instance: existing, db: tx })
        await tx.delete(t).where(eq(pkColumn, id))
        await signals.postDelete.send(t, { table: t, instance: existing, db: tx })
        return existing as Row<T>
      })
    },

    bulkDelete(target) {
      const where = Array.isArray(target)
        ? (target.length ? inArray(pkColumn, [...target]) : sql`false`)
        : buildWhere(table, target as WhereInput<T>)
      return run(async (tx) => {
        const rows = await selectWhere(tx, where)
        if (!rows.length) return 0
        for (const row of rows) await signals.preDelete.send(t, { table: t, instance: row, db: tx })
        await tx.delete(t).where(inArray(pkColumn, rows.map(r => r[pkKey])))
        for (const row of rows) await signals.postDelete.send(t, { table: t, instance: row, db: tx })
        return rows.length
      })
    },
  }
  return service
}
