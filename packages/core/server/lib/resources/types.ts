/** Types for public resource APIs. */
import type { PgTable } from 'drizzle-orm/pg-core'
import type { AdminWidget } from '../../../shared/admin'
import type { AuthAccess } from '../../../shared/auth'
import type { KnitPermissionInput, KnitPermissionRule, KnitResourceTypeInfo } from '../../../shared/knit-types'
import type { ResourceAction, ResourceLevel } from '../../../shared/resources'
import type { AuthSession } from '../auth'
import type { FieldKey, ModelDatabase, NewRow, Row, WhereInput } from '../models'

export type { ResourceAction, ResourceLevel } from '../../../shared/resources'

type MaybePromise<T> = T | Promise<T>

/** The signed-in user as resources see it. */
export type ResourceUser = AuthSession['user']

/**
 * The request event. Inside Nitro this is the full h3 `H3Event` (merged in by
 * `server/utils/resources.ts`); it is declared structurally here so this module needs no h3 import.
 */
export interface ResourceEvent {
  path: string
  headers: Headers
}

/** Everything a permission rule, scope, hook or serializer gets. */
export interface ResourceContext<T extends PgTable = PgTable> {
  event: ResourceEvent
  action: ResourceAction
  session: AuthSession | null
  /** `null` when signed out (or banned). */
  user: ResourceUser | null
  access: AuthAccess
  /** True if the user holds the permission; superusers hold every permission. */
  can: (perm: KnitPermissionInput) => boolean
  /** The request's database (`useDB()`). */
  db: ModelDatabase
  resource: ResourceDefinition<T>
  /** The row being retrieved, updated or deleted (inside `scope`), for row-level rules. */
  row?: Row<T>
}

/**
 * Who may perform an action:
 * - `'public'`: anyone; `'authenticated'`: any signed-in user; `'staff'` / `'superuser'`: by role
 * - `'<app>.<codename>'`: a permission (`blog.add_comment`)
 * - a function `(ctx) => boolean`; it sees `ctx.row` on retrieve/update/delete
 * - an array: allowed if **any** entry allows (use `allOf(...)` for "all of")
 */
export type ResourceRule<T extends PgTable = PgTable> =
  | ResourceLevel
  | KnitPermissionRule
  | ((ctx: ResourceContext<T>) => MaybePromise<boolean>)
  | readonly ResourceRule<T>[]

export type ResourcePermissions<T extends PgTable = PgTable> = Partial<Record<ResourceAction, ResourceRule<T>>>

/** What `serialize` returns: any JSON-serializable object. */
export type SerializedRow = Record<string, unknown>

/**
 * `Slug`, `Filter` and `Serialized` are inferred by `defineResource()` from the literal `slug`,
 * the literal `filterFields` and what `serialize` returns; they type `useResource('<slug>')`.
 */
export interface ResourceOptions<
  T extends PgTable,
  P = undefined,
  Slug extends string = string,
  Filter extends FieldKey<T> = FieldKey<T>,
  Serialized extends SerializedRow = SerializedRow,
> {
  /** URL segment: `<prefix>/<slug>`. Default: the table name. */
  slug?: Slug
  /** Singular label (OpenAPI schema name, form titles). Default: the model's `verboseName`. */
  label?: string
  labelPlural?: string
  /** Only these fields are exposed, in this order. The primary key is always included. */
  fields?: readonly FieldKey<T>[]
  /** Never exposed. */
  exclude?: readonly FieldKey<T>[]
  /** Exposed but never written from request bodies. Hooks may still set them. */
  readonlyFields?: readonly FieldKey<T>[]
  /** Matched with ILIKE by `?q=`. */
  searchFields?: readonly FieldKey<T>[]
  /** Filterable with `?<field>=value` and `?<field>__gte|__lte|__year…=`. */
  filterFields?: readonly Filter[]
  /** Fields allowed in `?sort=`. Default: every visible scalar field. */
  orderingFields?: readonly FieldKey<T>[]
  /** Default order. Default: the model's `ordering`, else the primary key descending. */
  ordering?: readonly (FieldKey<T> | `-${FieldKey<T>}`)[]
  /** Default page size. Default: the model's `perPage`, else 20. */
  perPage?: number
  /** Largest `?perPage=` honoured. Default 100. */
  maxPerPage?: number
  /** Field used to label rows in `_choices`. Default: name/title/label/email/slug, else the primary key. */
  displayField?: FieldKey<T>
  /** Form widget overrides (same widgets as the admin). */
  widgets?: Partial<Record<FieldKey<T>, AdminWidget>>
  /** Form field labels. */
  labels?: Partial<Record<FieldKey<T>, string>>
  /** Help text under form fields. */
  help?: Partial<Record<FieldKey<T>, string>>
  /** Per action; reads default to `'public'`, writes (`create`/`update`/`delete`) to deny. */
  permissions?: ResourcePermissions<T>
  /**
   * Row-level scoping: rows outside the returned filter don't exist for
   * this request (list, retrieve, update and delete; `ctx.action` says which). `undefined` = all rows.
   */
  scope?: (ctx: ResourceContext<T>) => MaybePromise<WhereInput<T> | undefined>
  /** Adjust validated-to-be payload before `useModel().create`. Return the data to write. */
  beforeCreate?: (data: Partial<NewRow<T>>, ctx: ResourceContext<T>) => MaybePromise<Partial<NewRow<T>> | void>
  /** Same for updates; `ctx.row` is the stored row. */
  beforeUpdate?: (data: Partial<NewRow<T>>, ctx: ResourceContext<T>) => MaybePromise<Partial<NewRow<T>> | void>
  /**
   * Runs once per response before `serialize`, with every row about to be serialized:
   * load related data in one query and return it.
   */
  prefetch?: (rows: Row<T>[], ctx: ResourceContext<T>) => MaybePromise<P>
  /** Shape one row for output. Default: the visible fields. */
  serialize?: (row: Row<T>, ctx: ResourceContext<T>, prefetched: P) => MaybePromise<Serialized>
}

/** A resource returned by `defineResource()`; export it from `<layer>/server/resources/*.ts`. */
export interface ResourceDefinition<
  T extends PgTable = PgTable,
  Slug extends string = string,
  Filter extends string = string,
  Serialized = never,
> {
  readonly kind: 'knit-resource'
  readonly table: T
  readonly slug: Slug
  readonly options: ResourceOptions<T, unknown>
  /** Type-only (never set): what `Knit.Resources` reads the filter fields and row shape from. */
  readonly '~types'?: KnitResourceTypeInfo<Filter, Serialized>
}
