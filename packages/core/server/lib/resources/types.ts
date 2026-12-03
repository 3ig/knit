/** Types for public resource APIs. */
import type { PgTable } from 'drizzle-orm/pg-core'
import type { AdminWidget } from '../../../shared/admin'
import type { AuthAccess } from '../../../shared/auth'
import type { KnitPermissionInput, KnitPermissionRule, KnitResourceTypeInfo } from '../../../shared/knit-types'
import type { ResourceAction, ResourceLevel } from '../../../shared/resources'
import type { AuthSession } from '../auth'
import type { ActorOrganization, FieldKey, ModelDatabase, NewRow, Row, WhereInput } from '../models'
import type { RateLimitOption } from '../rate-limit'

export type { ResourceAction, ResourceLevel } from '../../../shared/resources'

type MaybePromise<T> = T | Promise<T>

/** The signed-in user as resources see it. */
export type ResourceUser = AuthSession['user']

/**
 * The request event. Inside Nitro this is the full h3 `H3Event` (merged in by
 * `server/utils/resources.ts`); it is declared structurally here so this module needs no h3 import.
 */
export interface ResourceEvent {
  /** Request path, including the query string. */
  path: string
  /** Request headers. */
  headers: Headers
}

/** Everything a permission rule, scope, hook or serializer gets. */
export interface ResourceContext<T extends PgTable = PgTable> {
  /** The request event; use it with h3 helpers such as `getQuery` and `getHeader`. */
  event: ResourceEvent
  /** The action being performed: `list`, `retrieve`, `create`, `update` or `delete`. */
  action: ResourceAction
  /** The current session, or `null` when signed out (or banned). */
  session: AuthSession | null
  /** `null` when signed out (or banned). */
  user: ResourceUser | null
  /** The user's roles and permissions (empty when signed out). */
  access: AuthAccess
  /** True if the user holds the permission; superusers hold every permission. */
  can: (perm: KnitPermissionInput) => boolean
  /** The session's active organization and the user's role there, or `null` (see docs/organizations.md). */
  organization?: ActorOrganization | null
  /** The request's database (`useDB()`). */
  db: ModelDatabase
  /** The resource handling the request. */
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
export type ResourceRule<T extends PgTable = PgTable>
  = | ResourceLevel
    | KnitPermissionRule
    | ((ctx: ResourceContext<T>) => MaybePromise<boolean>)
    | readonly ResourceRule<T>[]

/** A rule per action. Actions left out use the defaults: reads `'public'`, writes denied. */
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
  /**
   * URL segment: `<prefix>/<slug>`. Letters, digits, `-` and `_`; not `openapi.json`, `docs`,
   * `_schema` or `_choices`.
   * @default the table name
   */
  slug?: Slug
  /**
   * Singular label (OpenAPI schema name, form titles, messages).
   * @default the model's `verboseName`
   */
  label?: string
  /**
   * Plural label (OpenAPI tag, messages).
   * @default the model's `verboseNamePlural`
   */
  labelPlural?: string
  /**
   * Only these fields are exposed, in this order. The primary key is always included.
   * @default every field
   */
  fields?: readonly FieldKey<T>[]
  /** Never exposed. */
  exclude?: readonly FieldKey<T>[]
  /**
   * Exposed but never written from request bodies; hooks may still set them. Generated columns
   * and default-valued primary keys are always read-only.
   */
  readonlyFields?: readonly FieldKey<T>[]
  /** Matched with ILIKE by `?q=`. Defaults to the model's `searchFields` (`defineModelMeta`); `[]` turns the search off. */
  searchFields?: readonly FieldKey<T>[]
  /**
   * Filterable with `?<field>=value` (exact match), `__gte`/`__lte` (dates) and
   * `__year`/`__month`/`__day`. Other query parameters are ignored. Also limits the `filters`
   * keys of `useResource('<slug>').list()`.
   */
  filterFields?: readonly Filter[]
  /**
   * Fields allowed in `?sort=`; anything else is a 400.
   * @default every visible scalar field
   */
  orderingFields?: readonly FieldKey<T>[]
  /**
   * Default order. The primary key is always the tiebreaker.
   * @default the model's `ordering`, else the primary key descending
   */
  ordering?: readonly (FieldKey<T> | `-${FieldKey<T>}`)[]
  /**
   * Default page size.
   * @default the model's `perPage`, else 20
   */
  perPage?: number
  /**
   * Largest `?perPage=` honoured.
   * @default 100
   */
  maxPerPage?: number
  /**
   * How lists are paged. `'page'`: numbered pages with a total (`?page=`), and cursor pages for a
   * request that sends `?cursor=`. `'cursor'`: cursor pages only, so the table is never counted;
   * `?page=` is a 400. Use it for large tables.
   * @default 'page'
   * @experimental
   */
  pagination?: 'page' | 'cursor'
  /**
   * Field used to label rows in `_choices`.
   * @default name/title/label/email/slug, else the primary key
   */
  displayField?: FieldKey<T>
  /** Form widget overrides (same widgets as the admin). Inferred from the column by default. */
  widgets?: Partial<Record<FieldKey<T>, AdminWidget>>
  /** Form field labels. Inferred from the field name by default. */
  labels?: Partial<Record<FieldKey<T>, string>>
  /** Help text under form fields. */
  help?: Partial<Record<FieldKey<T>, string>>
  /**
   * A rule per action. Signed out and denied is a 401, signed in and denied a 403.
   * @default reads (`list`, `retrieve`) `'public'`; writes (`create`, `update`, `delete`) denied
   */
  permissions?: ResourcePermissions<T>
  /**
   * How often one caller (a token, a signed-in user, else an address) may call this resource:
   * one rule for everything, or one each for reads and writes. `false` is no limit. Over the
   * limit is a 429 with `Retry-After`.
   * @default the `knit.rateLimit.reads` / `knit.rateLimit.writes` settings, shared with every other route
   * @experimental
   * @example
   * rateLimit: { read: { max: 300 }, write: { max: 10, window: 3600 } }
   */
  rateLimit?: RateLimitOption | { read?: RateLimitOption, write?: RateLimitOption }
  /**
   * Row-level scoping: rows outside the returned filter (`{ field: value }`, `sql` or a callback)
   * don't exist for this request and answer 404 (list, retrieve, update and delete; `ctx.action`
   * says which). `undefined` = all rows.
   */
  scope?: (ctx: ResourceContext<T>) => MaybePromise<WhereInput<T> | undefined>
  /**
   * Receives the writable fields from the request body before `useModel().create`; returns the
   * data to write. Keys it adds are written even if read-only.
   */
  beforeCreate?: (data: Partial<NewRow<T>>, ctx: ResourceContext<T>) => MaybePromise<Partial<NewRow<T>> | void>
  /** Same as `beforeCreate`, for updates; `ctx.row` is the stored row. */
  beforeUpdate?: (data: Partial<NewRow<T>>, ctx: ResourceContext<T>) => MaybePromise<Partial<NewRow<T>> | void>
  /**
   * Runs once per response before `serialize`, with every row about to be serialized:
   * load related data in one query and return it.
   */
  prefetch?: (rows: Row<T>[], ctx: ResourceContext<T>) => MaybePromise<P>
  /**
   * Shapes one row for output. `row` is the full row (excluded fields included).
   * @default the visible fields
   */
  serialize?: (row: Row<T>, ctx: ResourceContext<T>, prefetched: P) => MaybePromise<Serialized>
}

/** A resource returned by `defineResource()`; export it from `<layer>/server/resources/*.ts`. */
export interface ResourceDefinition<
  T extends PgTable = PgTable,
  Slug extends string = string,
  Filter extends string = string,
  Serialized = never,
> {
  /** Brand that marks the object as a resource. */
  readonly 'kind': 'knit-resource'
  /** The Drizzle table the resource exposes. */
  readonly 'table': T
  /** URL segment under the resource prefix. */
  readonly 'slug': Slug
  /** The options passed to `defineResource()`. */
  readonly 'options': ResourceOptions<T, unknown>
  /** Type-only (never set): what `Knit.Resources` reads the filter fields and row shape from. */
  readonly '~types'?: KnitResourceTypeInfo<Filter, Serialized>
}
