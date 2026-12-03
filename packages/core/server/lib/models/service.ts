/**
 * The model service.
 *
 *   const posts = useModel(tables.post)
 *   await posts.create({ title: 'Hi', slug: 'hi' })      // validated, signals fired
 *   await posts.paginate({ where: { published: true } }, { page: 2 })
 *
 * Every write runs in a transaction: validation, `clean()`, `preSave`, the statement and
 * `postSave` either all succeed or nothing is written. Receivers can defer work until the commit
 * with `onCommit(db, fn)` (see `transaction.ts`).
 */
import { and, asc, desc, eq, getTableColumns, getTableName, inArray, is, isNull, sql, SQL } from 'drizzle-orm'
import type { PgColumn, PgTable } from 'drizzle-orm/pg-core'
import { constraintToValidationError, DoesNotExistError, MultipleObjectsReturnedError, PermissionDeniedError, ValidationError } from './errors'
import { checkPolicyRule, policyApplies, policyContext, type ModelActor, type ModelPolicy } from './policy'
import { searchVectorInfo } from './columns'
import { modelRequestContext } from './context'
import { ensureHistoryReceivers, readHistory } from './history'
import { keysetPage, keysetTerms } from './keyset'
import { notDeletedWhere, softDeleteColumnOf, type DeletedMode } from './soft-delete'
import { accessHasPerm, hardDeletePermission } from '../../../shared/auth'
import { getModelMeta, resolveModelDatabase } from './registry'
import { signals } from './signals'
import { atomic } from './transaction'
import { columnsOf, primaryKeyOf } from './table'
import type {
  CursorPage,
  CursorPaginateOptions,
  FieldKey,
  FindOptions,
  HistoryEntry,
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
import { knitError } from '../../../shared/errors'

/** Options for `useModel`. */
export interface UseModelOptions {
  /** Database or transaction to use. Default: the bound database (`useDB()` on the server). */
  db?: ModelDatabase
  /**
   * Act as this user: the model's row-level `policy` applies (reads are scoped, writes checked).
   * Same as `useModel(table).as(actor)`. Omitted: no policy, every row.
   */
  actor?: ModelActor
  /**
   * For a model with `softDelete`: which rows reads see, live ones (`exclude`, the default), every
   * row (`include`, as `withDeleted()`) or the trash (`only`, as `onlyDeleted()`).
   */
  deleted?: DeletedMode
}

/**
 * Options for `search()`.
 * @experimental
 */
export interface SearchOptions<T extends PgTable> {
  /** More conditions, ANDed with the search. */
  where?: WhereInput<T>
  /**
   * Most rows to return, best matches first.
   * @default 50
   */
  limit?: number
  /**
   * Add a `headline` to each row: an excerpt of this field with the matching words in `<b>…</b>`.
   * The field's text is HTML-escaped before it is highlighted, so the only markup in the result is
   * the highlighting: it is safe for `v-html`. Pass `{ field, options }` for `ts_headline` options,
   * e.g. `'MaxWords=20, MinWords=10'` (markers you set with `StartSel`/`StopSel` are output as given).
   */
  headline?: FieldKey<T> | { field: FieldKey<T>, options?: string }
}

/**
 * A row returned by `search()`: the row, its `rank` (higher is better) and, when asked for, a `headline`.
 * @experimental
 */
export type SearchResult<T extends PgTable> = Row<T> & { rank: number, headline?: string }

/**
 * Reads and writes one table, returned by `useModel`. Every write is validated (the table's
 * drizzle-zod schema, then the model's field validators and `clean()`), fires the model signals
 * and runs in a transaction.
 */
export interface ModelService<T extends PgTable> {
  /** The Drizzle table this service works on. */
  readonly table: T
  /** The table's model options, with defaults filled in. */
  readonly meta: ResolvedModelMeta<T>
  /** JS key of the primary key column. */
  readonly pk: string
  /** The database or transaction queries run on. */
  readonly db: ModelDatabase

  /**
   * One row by primary key or filter. Throws `DoesNotExistError` / `MultipleObjectsReturnedError`.
   *
   * @example
   * ```ts
   * const post = await useModel(tables.post).get(id)
   * const bySlug = await useModel(tables.post).get({ slug: 'hello-world' })
   * ```
   */
  get(target: PrimaryKeyValue | WhereInput<T>): Promise<Row<T>>
  /** The first matching row, or `undefined`. */
  first(query?: FindOptions<T>): Promise<Row<T> | undefined>
  /**
   * Matching rows, in the given order (default: the `ordering` meta).
   *
   * @example
   * ```ts
   * const posts = useModel(tables.post)
   * const latest = await posts.find({ where: { published: true }, orderBy: '-createdAt', limit: 10 })
   * const drafts = await posts.find({ where: t => isNull(t.publishedAt) })
   * ```
   */
  find(query?: FindOptions<T>): Promise<Row<T>[]>
  /** Alias of `find`. */
  filter(query?: FindOptions<T>): Promise<Row<T>[]>
  /** Number of matching rows (every row without a filter). */
  count(where?: WhereInput<T>): Promise<number>
  /** True if at least one row matches. */
  exists(where?: WhereInput<T>): Promise<boolean>
  /**
   * One page of matching rows plus the total count. `perPage` is clamped to 1–1000 and defaults
   * to the `perPage` meta, else 25.
   *
   * @example
   * ```ts
   * const { items, total, pages } = await useModel(tables.post).paginate({ where: { published: true } }, { page: 2 })
   * ```
   */
  paginate(query: FindOptions<T> | undefined, options?: PaginateOptions): Promise<Page<Row<T>>>
  /**
   * One page of matching rows by cursor: no count, and every page costs the same, however deep.
   * For large tables and "load more" lists. Rows come in `orderBy` (default: the model's
   * `ordering`), then by primary key; pass the page's `next` as `after` for the one that follows.
   *
   * `orderBy` takes field names only (no SQL expressions). With `search`, rows are filtered by
   * the search and keep that ordering (not best match first). A malformed cursor throws
   * `InvalidCursorError` (a 400).
   *
   * @experimental
   * @example
   * ```ts
   * const posts = useModel(tables.post)
   * let page = await posts.paginateCursor({ where: { published: true }, orderBy: '-publishedAt' }, { perPage: 50 })
   * while (page.next) page = await posts.paginateCursor({ where: { published: true }, orderBy: '-publishedAt' }, { after: page.next, perPage: 50 })
   * ```
   */
  paginateCursor(query: FindOptions<T> | undefined, options?: CursorPaginateOptions): Promise<CursorPage<Row<T>>>

  /**
   * Validates and inserts a row, firing `preSave` / `postSave`. Throws `ValidationError` with
   * field-level issues (unique, foreign-key and not-null violations included).
   *
   * @example
   * ```ts
   * const post = await useModel(tables.post).create({ title: 'Hello', slug: 'hello' })
   * ```
   */
  create(data: NewRow<T>, options?: WriteOptions): Promise<Row<T>>
  /**
   * Like `create`, for untrusted payloads (request bodies, fixtures): strings are coerced. Neither
   * accepts a value for the `softDelete` field (a `ValidationError`): rows reach the trash through
   * `delete()` only.
   */
  createFromInput(input: unknown, options?: WriteOptions): Promise<Row<T>>
  /**
   * Validates and updates the given fields of one row, locking it for the transaction. Field
   * validators run for the changed fields; `clean()` sees the stored row merged with the changes.
   * Throws `DoesNotExistError` / `ValidationError`.
   *
   * @example
   * ```ts
   * const post = await useModel(tables.post).update(id, { published: true })
   * ```
   */
  update(id: PrimaryKeyValue, data: Partial<NewRow<T>>, options?: WriteOptions): Promise<Row<T>>
  /**
   * Like `update`, for untrusted payloads. An empty payload is a `ValidationError`, as is a value
   * for the `softDelete` field (use `delete()` and `restore()`).
   */
  updateFromInput(id: PrimaryKeyValue, input: unknown, options?: WriteOptions): Promise<Row<T>>
  /**
   * Deletes one row and returns it. Throws `DoesNotExistError`. With `softDelete`, moves the row to
   * the trash instead (sets the field; delete signals get `soft: true`) and returns it as stored.
   */
  delete(id: PrimaryKeyValue): Promise<Row<T>>
  /**
   * Deletes rows by primary keys or filter, firing delete signals per row. Returns the count. With
   * `softDelete`, moves them to the trash.
   */
  bulkDelete(target: readonly PrimaryKeyValue[] | WhereInput<T>): Promise<number>
  /**
   * The same service, reading every row of a soft-delete model, the trash included.
   * Throws `KNIT_E1306` for a model without `softDelete`.
   */
  withDeleted(): ModelService<T>
  /** The same service, reading only the trash of a soft-delete model. Throws `KNIT_E1306` without `softDelete`. */
  onlyDeleted(): ModelService<T>
  /**
   * Takes a soft-deleted row out of the trash and returns it. Acting as someone, the policy's
   * `change` rule must allow it. Fires `postSave` with `restored: true`. Throws `DoesNotExistError`
   * when the row is not in the trash, and `KNIT_E1306` without `softDelete`.
   * @example
   * ```ts
   * await useModel(tables.post).restore(id)
   * ```
   */
  restore(id: PrimaryKeyValue): Promise<Row<T>>
  /**
   * Removes a row for good, in the trash or not (delete signals get `soft: false`). Acting as
   * someone, they need the `<app>.hard_delete_<model>` permission (superusers have it) and the
   * policy's `delete` rule. With `history`, the row's earlier entries are deleted too and the
   * delete is recorded without field values (`history: { purgeOnHardDelete: false }` keeps the
   * entries). Throws `KNIT_E1306` without `softDelete`.
   */
  hardDelete(id: PrimaryKeyValue): Promise<Row<T>>
  /**
   * The change history of one row, newest first (`defineModelMeta(table, { history })`). Acting as
   * someone, the row must be one they may see (the trash included).
   */
  history(id: PrimaryKeyValue): Promise<HistoryEntry[]>
  /**
   * Full-text search over the model's `search` vector, best matches first (`ts_rank_cd`). `q` is
   * read like a web search box: words, `"a phrase"`, `-without`, `or`. Respects the policy and the
   * trash like every read. Throws `KNIT_E1307` for a model without `search`.
   * @example
   * ```ts
   * const hits = await useModel(tables.post).search('nuxt layers', { where: { published: true }, headline: 'body' })
   * ```
   */
  search(q: string, options?: SearchOptions<T>): Promise<SearchResult<T>[]>
  /**
   * The same service acting as `actor`: the model's row-level `policy` applies. Reads only see the
   * policy's `scope` (and rows passing `view`); `update`, `delete` and `create` check the rule against
   * the stored row (locked in the transaction) and throw a `PermissionDeniedError` (403). A row
   * outside the scope is "not found". Superusers bypass the policy.
   * @example
   * ```ts
   * const posts = useModel(tables.post).as({ user: session.user, access: session.access })
   * await posts.update(id, { title })   // 403 unless the policy lets this user change the post
   * ```
   */
  as(actor: ModelActor): ModelService<T>
  /** Whether the current actor may `view`, `change` or `delete` `row` under the policy (true without an actor). */
  can(action: 'view' | 'change' | 'delete', row: Row<T>): Promise<boolean>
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

/** `text`, HTML-escaped in SQL (`&`, `<`, `>`, `"`). */
function escapeHtmlSql(text: SQL): SQL {
  return sql`replace(replace(replace(replace(${text}, '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), '"', '&quot;')`
}

/**
 * @internal A row-level policy's `scope` as SQL. Unlike an ordinary filter, a field whose value is
 * `undefined` matches nothing (not everything): `{ authorId: ctx.user?.id }` hides every row from a
 * visitor instead of showing them all.
 */
export function buildScopeWhere<T extends PgTable>(table: T, scope: WhereInput<T> | undefined): SQL | undefined {
  if (scope !== null && typeof scope === 'object' && !is(scope, SQL) && Object.values(scope as AnyRow).some(value => value === undefined)) return sql`false`
  return buildWhere(table, scope)
}

/** @internal Translates a `WhereInput` into SQL. */
export function buildWhere<T extends PgTable>(table: T, where: WhereInput<T> | undefined): SQL | undefined {
  if (where === undefined) return undefined
  if (is(where, SQL)) return where
  if (typeof where === 'function') return where(columnsOf(table) as T['_']['columns'])
  const columns = columnsOf(table)
  const parts: SQL[] = []
  for (const [key, value] of Object.entries(where as AnyRow)) {
    if (value === undefined) continue
    const column = columns[key]
    if (!column) throw knitError('KNIT_E1303', `[knit:models] Unknown field "${key}" in filter for ${getModelMeta(table).verboseName}. Fields: ${Object.keys(columns).join(', ')}.`)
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
    if (!column) throw knitError('KNIT_E1303', `[knit:models] Unknown field "${key}" in ordering for ${getModelMeta(table).verboseName}. Fields: ${Object.keys(columns).join(', ')} (prefix with - for descending).`)
    return descending ? desc(column) : asc(column)
  })
}

/**
 * Returns the model service for `table`: validated writes, signals and query helpers. Uses the
 * bound database (`useDB()` on the server, the CLI's database in `manage`) unless `options.db`
 * is given, e.g. a transaction.
 *
 * @signature useModel(table, options?: { db?: ModelDatabase }): ModelService<typeof table>
 * @example
 * ```ts
 * const posts = useModel(tables.post)
 * const post = await posts.create({ title: 'Hello', slug: 'hello' })
 * await posts.update(post.id, { published: true })
 * const page = await posts.paginate({ where: { published: true } }, { page: 1, perPage: 20 })
 * ```
 */
export function useModel<T extends PgTable>(table: T, options: UseModelOptions = {}): ModelService<T> {
  const db = options.db ?? resolveModelDatabase()
  ensureHistoryReceivers(table)
  const meta = getModelMeta(table)
  const rawMeta = meta as unknown as ModelMeta<PgTable>
  const { key: pkKey, column: pkColumn } = primaryKeyOf(table)
  const columns = columnsOf(table)
  const t: PgTable = table
  const name = meta.verboseName
  const actor = options.actor
  const deletedMode: DeletedMode = options.deleted ?? 'exclude'
  const softDelete = softDeleteColumnOf(table)
  // The row-level policy, when acting as someone it applies to (not a superuser).
  const policy: ModelPolicy<PgTable> | undefined = policyApplies(rawMeta.policy, actor) ? rawMeta.policy : undefined
  /** `where`, narrowed to the rows this service reads: the trash setting, then the policy's scope. */
  const scoped = async (where: SQL | undefined, mode: DeletedMode = deletedMode): Promise<SQL | undefined> => {
    const trash = notDeletedWhere(table, mode)
    const base = trash && where ? and(trash, where) : (trash ?? where)
    if (!policy?.scope) return base
    const scope = buildScopeWhere(table, await policy.scope(policyContext(actor!)) as WhereInput<T> | undefined)
    return scope && base ? and(scope, base) : (scope ?? base)
  }
  /** Who signal receivers (and the change history) see as writing. */
  const writer = (): ModelActor | null => actor ?? modelRequestContext()?.actor ?? null
  const requireSoftDelete = (what: string): { key: string, column: PgColumn } => {
    if (!softDelete) throw knitError('KNIT_E1306', `[knit:models] ${what}: ${name} has no soft delete. Add \`softDelete: '<field>'\` to defineModelMeta(${getTableName(table)}, …) and a softDeleteColumn() field.`)
    return softDelete
  }
  /** The search vector column and its language. */
  const searchColumn = (): { column: PgColumn, language: string } => {
    const key = rawMeta.search as string | undefined
    const column = key ? columns[key] : undefined
    const info = searchVectorInfo(column)
    if (!column || !info) throw knitError('KNIT_E1307', `[knit:models] search(): ${name} has no search vector. Add a searchVector() field and \`search: '<field>'\` to defineModelMeta(${getTableName(table)}, …).`)
    return { column, language: info.language }
  }
  /**
   * The trash stamp is set by `delete()` and cleared by `restore()`, which check the policy's rules
   * and fire the signals (and the history). A write that carries a value for it would skip all of
   * that, so it is refused; `null` (what a live row already holds) is let through.
   */
  const refuseTrashStamp = (data: AnyRow): void => {
    if (!softDelete || data[softDelete.key] === null || data[softDelete.key] === undefined) return
    throw new ValidationError([{ path: softDelete.key, message: 'This field is set by deleting and restoring; it cannot be written.' }])
  }
  const tsQuery = (language: string, q: string): SQL => sql`websearch_to_tsquery(${language}::regconfig, ${q})`
  const searchParts = (q: string | undefined): { where: SQL, rank: SQL } | undefined => {
    const text = q?.trim()
    if (!text) return undefined
    const { column, language } = searchColumn()
    const query = tsQuery(language, text.slice(0, 500))
    return { where: sql`${column} @@ ${query}`, rank: sql`ts_rank_cd(${column}, ${query})` }
  }
  const allowed = async (action: 'view' | 'change' | 'delete', row: AnyRow, values?: AnyRow): Promise<boolean> =>
    policy ? checkPolicyRule(policy[action], policyContext(actor!, { row: row as Row<PgTable>, ...(values ? { values: values as Partial<NewRow<PgTable>> } : {}) })) : true

  /**
   * After a write, inside its transaction: the row must still be one the actor may see (its scope and
   * `view`), so a write can't move a row out of the actor's own reach (into another team, say).
   */
  const assertStillVisible = async (tx: ModelDatabase, row: AnyRow, action: 'create' | 'change'): Promise<void> => {
    if (!policy) return
    if (policy.scope) {
      const [hit] = await tx.select({ pk: pkColumn as PgColumn }).from(t).where(await scoped(eq(pkColumn, row[pkKey] as PrimaryKeyValue), 'exclude')).limit(1)
      if (!hit) throw new PermissionDeniedError(name, action)
    }
    if (!(await allowed('view', row))) throw new PermissionDeniedError(name, action)
  }

  /**
   * Giving a row to someone else (its `assignOwner` field set to another user) needs the `change` rule
   * to pass for the row as it would be: editors who may change any row can, owners alone can't.
   */
  const assertOwnerChange = async (row: AnyRow, values: AnyRow, action: 'create' | 'change'): Promise<void> => {
    const owner = policy?.assignOwner
    if (!policy || !owner || !(owner in values) || values[owner] === actor?.user?.id) return
    if (!(await allowed('change', row, values))) throw new PermissionDeniedError(name, action)
  }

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

  const find = async (query: FindOptions<T> = {}, stable = false): Promise<Row<T>[]> => {
    const search = searchParts(query.search)
    let builder = db.select().from(t).where(await scoped(and(buildWhere(table, query.where), search?.where))).$dynamic()
    const order = [
      ...(search && query.orderBy === undefined ? [desc(search.rank)] : []),
      ...buildOrderBy(table, query.orderBy, meta),
    ]
    // Many rows share a rank (or an ordering value): the primary key settles ties, so a search and
    // the pages of `paginate()` come back in the same order every time.
    if (search || stable) order.push(asc(pkColumn))
    if (order.length) builder = builder.orderBy(...order)
    if (query.limit !== undefined) builder = builder.limit(query.limit)
    if (query.offset) builder = builder.offset(query.offset)
    const rows = (await builder) as AnyRow[]
    if (!policy?.view) return rows as Row<T>[]
    // `view` runs per row after the query; prefer `scope` for lists (counts only see the scope).
    const visible = await Promise.all(rows.map(row => allowed('view', row)))
    return rows.filter((_, i) => visible[i]) as Row<T>[]
  }

  const count = async (where?: WhereInput<T>, search?: string): Promise<number> =>
    Number(await db.$count(t, await scoped(and(buildWhere(table, where), searchParts(search)?.where))))

  /**
   * Loads the row being changed and locks it until the transaction ends. Acting as someone, a row
   * outside the policy's scope is not found, and `action`'s rule must allow it.
   */
  const lockRow = async (tx: ModelDatabase, id: PrimaryKeyValue, action?: 'change' | 'delete', values?: AnyRow, mode?: DeletedMode): Promise<AnyRow> => {
    // Writes always target live rows unless told otherwise (restore: the trash; hard delete: any).
    const [row] = await tx.select().from(t).where(await scoped(eq(pkColumn, id), mode ?? 'exclude')).for('update') as AnyRow[]
    if (!row || (action && !(await allowed('view', row)))) throw new DoesNotExistError(name)
    // A `change` rule sees the stored row and the incoming `values`, so it can refuse a change (a role, a status).
    if (action && !(await allowed(action, row, values))) throw new PermissionDeniedError(name, action)
    return row
  }

  /**
   * The policy's `assignOrganization` field may only hold the actor's active organization (a
   * superuser, or a plain service without an actor, may set any).
   */
  const assertOrganization = (values: AnyRow, action: 'create' | 'change'): void => {
    const field = policy?.assignOrganization
    if (!field || !(field in values)) return
    if (values[field] !== (actor?.organization?.id ?? undefined)) throw new PermissionDeniedError(name, action)
  }

  const insert = async (values: unknown, fields?: readonly string[]): Promise<Row<T>> => {
    // The active organization fills an empty `assignOrganization` field before validation, so a
    // required column is satisfied (and again after it, when `fields` leaves the field out).
    const orgField = rawMeta.policy?.assignOrganization
    const activeOrg = actor?.organization?.id
    const isEmpty = (value: unknown): boolean => value === undefined || value === null || value === ''
    const input = orgField && activeOrg && values && typeof values === 'object' && isEmpty((values as AnyRow)[orgField])
      ? { ...(values as AnyRow), [orgField]: activeOrg }
      : values
    // Typed callers are validated too.
    const data = parseWrite(t, 'insert', input, fields)
    refuseTrashStamp(data)
    return run(async (tx) => {
      const issues = await runFieldValidators(rawMeta, data, Object.keys(rawMeta.validators ?? {}), { db: tx })
      if (issues.length) throw new ValidationError(issues)
      const owner = rawMeta.policy?.assignOwner
      if (owner && actor?.user && (data[owner] === undefined || data[owner] === null)) data[owner] = actor.user.id
      if (orgField && activeOrg && isEmpty(data[orgField])) data[orgField] = activeOrg
      assertOrganization(data, 'create')
      const changes = await rawMeta.clean?.(data, { created: true, db: tx })
      if (changes) Object.assign(data, changes)
      if (policy && !(await checkPolicyRule(policy.create, policyContext(actor!, { values: data as Partial<NewRow<PgTable>> })))) {
        throw new PermissionDeniedError(name, 'create')
      }
      await assertOwnerChange(data, data, 'create')
      const by = writer()
      await signals.preSave.send(t, { table: t, instance: data, created: true, db: tx, actor: by })
      const [row] = await tx.insert(t).values(data).returning() as AnyRow[]
      await assertStillVisible(tx, row!, 'create')
      await signals.postSave.send(t, { table: t, instance: row!, created: true, db: tx, actor: by })
      return row as Row<T>
    })
  }

  const change = async (id: PrimaryKeyValue, values: unknown, fromInput: boolean, fields?: readonly string[]): Promise<Row<T>> => {
    const data = parseWrite(t, 'update', values, fields)
    refuseTrashStamp(data)
    if (fromInput && Object.keys(data).length === 0) {
      throw new ValidationError([{ path: '', message: 'No editable fields were provided.' }])
    }
    return run(async (tx) => {
      const existing = await lockRow(tx, id, 'change', data)
      const merged: AnyRow = { ...existing, ...data }
      const issues = await runFieldValidators(rawMeta, merged, Object.keys(data), { db: tx })
      if (issues.length) throw new ValidationError(issues)
      const cleaned = await rawMeta.clean?.(merged, { created: false, existing, db: tx })
      if (cleaned) Object.assign(merged, cleaned)
      const by = writer()
      await signals.preSave.send(t, { table: t, instance: merged, created: false, existing, db: tx, actor: by })

      const set: AnyRow = {}
      for (const key of Object.keys(merged)) {
        if (!(key in columns)) continue
        if (key in data || !sameValue(merged[key], existing[key])) set[key] = merged[key]
      }
      const owner = policy?.assignOwner
      if (owner && owner in set && !sameValue(set[owner], existing[owner])) await assertOwnerChange(merged, set, 'change')
      const orgField = policy?.assignOrganization
      if (orgField && orgField in set && !sameValue(set[orgField], existing[orgField])) assertOrganization(set, 'change')
      let row = existing
      if (Object.keys(set).length) {
        const [updated] = await tx.update(t).set(set).where(eq(pkColumn, id)).returning() as AnyRow[]
        row = updated!
        await assertStillVisible(tx, row, 'change')
      }
      await signals.postSave.send(t, { table: t, instance: row, created: false, existing, db: tx, actor: by })
      return row as Row<T>
    })
  }

  /** Removes `existing` (already locked) for good, with the delete signals. */
  const removeRow = async (tx: ModelDatabase, existing: AnyRow): Promise<void> => {
    const by = writer()
    await signals.preDelete.send(t, { table: t, instance: existing, soft: false, db: tx, actor: by })
    await tx.delete(t).where(eq(pkColumn, existing[pkKey] as PrimaryKeyValue))
    await signals.postDelete.send(t, { table: t, instance: existing, soft: false, db: tx, actor: by })
  }

  /** Moves locked rows to the trash with the delete signals (`soft: true`); returns them as stored. */
  const trashRows = async (tx: ModelDatabase, rows: AnyRow[], soft: { key: string, column: PgColumn }): Promise<AnyRow[]> => {
    const by = writer()
    for (const row of rows) await signals.preDelete.send(t, { table: t, instance: row, soft: true, db: tx, actor: by })
    const updated = await tx.update(t).set({ [soft.key]: new Date() }).where(inArray(pkColumn, rows.map(r => r[pkKey]))).returning() as AnyRow[]
    const byId = new Map(updated.map(row => [row[pkKey], row]))
    const stored = rows.map(row => byId.get(row[pkKey]) ?? row)
    for (const row of stored) await signals.postDelete.send(t, { table: t, instance: row, soft: true, db: tx, actor: by })
    return stored
  }

  const service: ModelService<T> = {
    table,
    meta,
    pk: pkKey,
    db,

    async get(target) {
      const where = isPrimaryKeyValue(target) ? eq(pkColumn, target) : buildWhere(table, target)
      const rows = await selectWhere(db, await scoped(where), 2)
      if (!rows.length || !(await allowed('view', rows[0]!))) throw new DoesNotExistError(name)
      if (rows.length > 1) throw new MultipleObjectsReturnedError(name)
      return rows[0] as Row<T>
    },

    async first(query = {}) {
      const [row] = await find({ ...query, limit: 1 })
      return row
    },

    find: query => find(query),
    filter: query => find(query),
    count,

    async exists(where) {
      // With a `view` rule, a row it hides doesn't exist (as for `get`).
      if (policy?.view) return (await find(where === undefined ? {} : { where })).length > 0
      const rows = await db.select({ pk: pkColumn as PgColumn }).from(t).where(await scoped(buildWhere(table, where))).limit(1)
      return rows.length > 0
    },

    async paginate(query = {}, options = {}) {
      const perPage = Math.min(Math.max(Math.trunc(options.perPage ?? meta.perPage ?? 25), 1), 1000)
      const page = Math.max(Math.trunc(options.page ?? 1), 1)
      const [total, items] = await Promise.all([
        count(query.where, query.search),
        find({ ...query, limit: perPage, offset: (page - 1) * perPage }, true),
      ])
      return { items, total, page, perPage, pages: Math.max(1, Math.ceil(total / perPage)) }
    },

    async paginateCursor(query = {}, options = {}) {
      const perPage = Math.min(Math.max(Math.trunc(options.perPage ?? meta.perPage ?? 25), 1), 1000)
      const items: readonly OrderInput<T>[] = query.orderBy === undefined
        ? (meta.ordering ?? [])
        : (Array.isArray(query.orderBy) ? query.orderBy : [query.orderBy as OrderInput<T>])
      const fields: string[] = []
      for (const item of items) {
        if (typeof item !== 'string') throw knitError('KNIT_E1303', `[knit:models] paginateCursor() orders by field names only, and ${name} got an SQL expression. Order by a field (\`'-createdAt'\`), or use paginate().`)
        const key = item.startsWith('-') ? item.slice(1) : item
        if (!columns[key]) throw knitError('KNIT_E1303', `[knit:models] Unknown field "${key}" in ordering for ${name}. Fields: ${Object.keys(columns).join(', ')} (prefix with - for descending).`)
        fields.push(item)
      }
      const where = await scoped(and(buildWhere(table, query.where), searchParts(query.search)?.where))
      const { rows, next } = await keysetPage<AnyRow>(db, t, { where, terms: keysetTerms(columns, fields, pkKey), after: options.after ?? undefined, perPage })
      if (!policy?.view) return { items: rows as Row<T>[], next, perPage }
      // `view` runs per row after the query, as in `find()`: a page may hold fewer rows than `perPage`.
      const visible = await Promise.all(rows.map(row => allowed('view', row)))
      return { items: rows.filter((_, i) => visible[i]) as Row<T>[], next, perPage }
    },

    create: (data, options = {}) => insert(data, options.fields),
    createFromInput: (input, options = {}) => insert(input, options.fields),
    update: (id, data, options = {}) => change(id, data, false, options.fields),
    updateFromInput: (id, input, options = {}) => change(id, input, true, options.fields),

    delete(id) {
      return run(async (tx) => {
        const existing = await lockRow(tx, id, 'delete')
        if (softDelete) return (await trashRows(tx, [existing], softDelete))[0] as Row<T>
        await removeRow(tx, existing)
        return existing as Row<T>
      })
    },

    bulkDelete(target) {
      const where = Array.isArray(target)
        ? (target.length ? inArray(pkColumn, [...target]) : sql`false`)
        : buildWhere(table, target as WhereInput<T>)
      return run(async (tx) => {
        // Locked like a single delete, so a rule checks the rows as they are deleted.
        const rows = await tx.select().from(t).where(await scoped(where, 'exclude')).for('update') as AnyRow[]
        if (!rows.length) return 0
        // All or nothing: one row the actor may not see or delete refuses the whole batch.
        for (const row of rows) {
          if (!(await allowed('view', row))) throw new DoesNotExistError(name)
          if (!(await allowed('delete', row))) throw new PermissionDeniedError(name, 'delete')
        }
        if (softDelete) return (await trashRows(tx, rows, softDelete)).length
        const by = writer()
        for (const row of rows) await signals.preDelete.send(t, { table: t, instance: row, soft: false, db: tx, actor: by })
        await tx.delete(t).where(inArray(pkColumn, rows.map(r => r[pkKey])))
        for (const row of rows) await signals.postDelete.send(t, { table: t, instance: row, soft: false, db: tx, actor: by })
        return rows.length
      })
    },

    withDeleted() {
      requireSoftDelete('withDeleted()')
      return useModel(table, { db, ...(actor ? { actor } : {}), deleted: 'include' })
    },

    onlyDeleted() {
      requireSoftDelete('onlyDeleted()')
      return useModel(table, { db, ...(actor ? { actor } : {}), deleted: 'only' })
    },

    async restore(id) {
      const soft = requireSoftDelete('restore()')
      return run(async (tx) => {
        const existing = await lockRow(tx, id, 'change', { [soft.key]: null }, 'only')
        const [row] = await tx.update(t).set({ [soft.key]: null }).where(eq(pkColumn, id)).returning() as AnyRow[]
        await assertStillVisible(tx, row!, 'change')
        await signals.postSave.send(t, { table: t, instance: row!, created: false, existing, restored: true, db: tx, actor: writer() })
        return row as Row<T>
      })
    },

    async hardDelete(id) {
      requireSoftDelete('hardDelete()')
      return run(async (tx) => {
        if (actor && !actor.access.isSuperuser && !accessHasPerm(actor.access, hardDeletePermission(getTableName(table)))) {
          // Only rows the actor may see are refused with a 403; others are not found.
          await lockRow(tx, id, undefined, undefined, 'include')
          throw new PermissionDeniedError(name, 'hardDelete')
        }
        const existing = await lockRow(tx, id, 'delete', undefined, 'include')
        await removeRow(tx, existing)
        return existing as Row<T>
      })
    },

    async history(id) {
      if (policy) await useModel(table, { db, ...(actor ? { actor } : {}), deleted: 'include' }).get(id)
      return readHistory(db, t, id)
    },

    async search(q, options = {}) {
      const parts = searchParts(q)
      if (!parts) return []
      const { language } = searchColumn()
      const headline = typeof options.headline === 'string' ? { field: options.headline, options: undefined } : options.headline
      const headlineColumn = headline ? columns[headline.field] : undefined
      if (headline && !headlineColumn) throw knitError('KNIT_E1303', `[knit:models] Unknown field "${headline.field}" in search headline for ${name}. Fields: ${Object.keys(columns).join(', ')}.`)
      const query = tsQuery(language, q.trim().slice(0, 500))
      const selection: Record<string, unknown> = {
        ...getTableColumns(t),
        rank: sql<number>`${parts.rank}`.mapWith(Number),
        ...(headlineColumn
          // The text is HTML-escaped first (entities are single tokens to the text-search parser), so
          // the highlighting markers are the only markup in the result.
          ? { headline: sql<string>`ts_headline(${language}::regconfig, ${escapeHtmlSql(sql`coalesce(${headlineColumn}::text, '')`)}, ${query}${headline?.options ? sql`, ${headline.options}` : sql``})` }
          : {}),
      }
      const rows = await db.select(selection as never).from(t)
        .where(await scoped(and(buildWhere(table, options.where), parts.where)))
        .orderBy(desc(parts.rank), asc(pkColumn))
        .limit(Math.min(Math.max(Math.trunc(options.limit ?? 50), 1), 1000)) as AnyRow[]
      if (!policy?.view) return rows as SearchResult<T>[]
      const visible = await Promise.all(rows.map(row => allowed('view', row)))
      return rows.filter((_, i) => visible[i]) as SearchResult<T>[]
    },

    as: next => useModel(table, { db, actor: next, ...(options.deleted ? { deleted: options.deleted } : {}) }),
    can: (action, row) => allowed(action, row as AnyRow),
  }
  return service
}
