/** Types for public resource APIs (Django REST Framework: `ModelViewSet` + permission classes). */
import type { PgTable } from 'drizzle-orm/pg-core'
import type { AdminWidget } from '../../../shared/admin'
import type { AuthAccess } from '../../../shared/auth'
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

/** Everything a permission rule, scope, hook or serializer gets (DRF: `request` + `view`). */
export interface ResourceContext<T extends PgTable = PgTable> {
  event: ResourceEvent
  action: ResourceAction
  session: AuthSession | null
  /** `null` when signed out (or banned). */
  user: ResourceUser | null
  access: AuthAccess
  /** Django `user.has_perm(perm)`; superusers hold every permission. */
  can: (perm: string) => boolean
  /** The request's database (`useDB()`). */
  db: ModelDatabase
  resource: ResourceDefinition<T>
  /** The row being retrieved, updated or deleted (inside `scope`), for row-level rules. */
  row?: Row<T>
}

/**
 * Who may perform an action:
 * - `'public'`: anyone; `'authenticated'`: any signed-in user; `'staff'` / `'superuser'`: by role
 * - `'<app>.<codename>'`: a Django-style permission (`blog.add_comment`)
 * - a function `(ctx) => boolean`; it sees `ctx.row` on retrieve/update/delete (DRF `has_object_permission`)
 * - an array: allowed if **any** entry allows (use `allOf(...)` for "all of")
 */
export type ResourceRule<T extends PgTable = PgTable> =
  | ResourceLevel
  | `${string}.${string}`
  | ((ctx: ResourceContext<T>) => MaybePromise<boolean>)
  | readonly ResourceRule<T>[]

export type ResourcePermissions<T extends PgTable = PgTable> = Partial<Record<ResourceAction, ResourceRule<T>>>

/** What `serialize` returns: any JSON-serializable object. */
export type SerializedRow = Record<string, unknown>

export interface ResourceOptions<T extends PgTable, P = undefined> {
  /** URL segment: `<prefix>/<slug>`. Default: the table name. */
  slug?: string
  /** Singular label (OpenAPI schema name, form titles). Default: the model's `verboseName`. */
  label?: string
  labelPlural?: string
  /** Only these fields are exposed, in this order (DRF `fields`). The primary key is always included. */
  fields?: readonly FieldKey<T>[]
  /** Never exposed (DRF `exclude`). */
  exclude?: readonly FieldKey<T>[]
  /** Exposed but never written from request bodies (DRF `read_only_fields`). Hooks may still set them. */
  readonlyFields?: readonly FieldKey<T>[]
  /** Matched with ILIKE by `?q=` (DRF `search_fields`). */
  searchFields?: readonly FieldKey<T>[]
  /** Filterable with `?<field>=value` and `?<field>__gte|__lte|__year…=` (django-filter `filterset_fields`). */
  filterFields?: readonly FieldKey<T>[]
  /** Fields allowed in `?sort=` (DRF `ordering_fields`). Default: every visible scalar field. */
  orderingFields?: readonly FieldKey<T>[]
  /** Default order (DRF `ordering`). Default: the model's `ordering`, else the primary key descending. */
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
   * Row-level scoping (DRF `get_queryset`): rows outside the returned filter don't exist for
   * this request (list, retrieve, update and delete; `ctx.action` says which). `undefined` = all rows.
   */
  scope?: (ctx: ResourceContext<T>) => MaybePromise<WhereInput<T> | undefined>
  /** Adjust validated-to-be payload before `useModel().create` (DRF `perform_create`). Return the data to write. */
  beforeCreate?: (data: Partial<NewRow<T>>, ctx: ResourceContext<T>) => MaybePromise<Partial<NewRow<T>> | void>
  /** Same for updates; `ctx.row` is the stored row. */
  beforeUpdate?: (data: Partial<NewRow<T>>, ctx: ResourceContext<T>) => MaybePromise<Partial<NewRow<T>> | void>
  /**
   * Runs once per response before `serialize`, with every row about to be serialized
   * (Django `prefetch_related`): load related data in one query and return it.
   */
  prefetch?: (rows: Row<T>[], ctx: ResourceContext<T>) => MaybePromise<P>
  /** Shape one row for output (DRF `Serializer.to_representation`). Default: the visible fields. */
  serialize?: (row: Row<T>, ctx: ResourceContext<T>, prefetched: P) => MaybePromise<SerializedRow>
}

/** A resource returned by `defineResource()`; export it from `<layer>/server/resources/*.ts`. */
export interface ResourceDefinition<T extends PgTable = PgTable> {
  readonly kind: 'knit-resource'
  readonly table: T
  readonly slug: string
  readonly options: ResourceOptions<T, unknown>
}
