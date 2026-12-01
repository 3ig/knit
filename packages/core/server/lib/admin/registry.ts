/**
 * Django-style admin registry. Layers call `registerAdminModel()` from their `admin.ts`;
 * the auto-admin engine reads the registry to build list/edit views and REST endpoints.
 */
import { getTableName } from 'drizzle-orm'
import type { PgDatabase, PgQueryResultHKT, PgTable } from 'drizzle-orm/pg-core'
import type { AdminActionInput, AdminColor, AdminPermissions, AdminWidget } from '../../../shared/admin'
import { modelIdentity } from '../../../shared/auth'
import type { FrameworkAuth } from '../auth'
import { getLogger } from '../logger'
import { adminConfigProblems } from './checks'

/** JS property names of a table's selected row (not SQL column names). */
export type AdminField<T extends PgTable> = Extract<keyof T['$inferSelect'], string>

export type AdminOrdering<T extends PgTable> = AdminField<T> | `-${AdminField<T>}`

/** Extra permission beyond view/add/change/delete, e.g. `'publish_post'` → `blog.publish_post`. */
export type AdminCustomPermission = string | { codename: string, name?: string }
/** The signed-in admin running an action. */
export interface AdminActionUser {
  id: string
  email: string
  name: string
  role?: string | null
}

/** Drizzle database handed to action handlers (the project's `useDB()` instance). */
export type AdminDatabase = PgDatabase<PgQueryResultHKT, Record<string, unknown>>

/** Throw from an action handler to show `message` to the admin (HTTP 400) instead of a server error. */
export class AdminActionError extends Error {
  override name = 'AdminActionError'
}

export interface AdminActionResult {
  /** Shown as a toast and stored in the history entry. */
  message?: string
}

export interface AdminActionContext {
  /** Primary keys of the selected rows. */
  ids: (string | number)[]
  db: AdminDatabase
  user: AdminActionUser
}

/** A list-view action for the selected rows (Django: `ModelAdmin.actions`). */
export interface AdminAction {
  /** URL-safe identifier: `POST /api/_admin/:model/_actions/:name`. */
  name: string
  label: string
  icon?: string
  /** Ask before running; a string replaces the default confirmation text. */
  confirm?: boolean | string
  color?: AdminColor
  handler: (context: AdminActionContext) => AdminActionResult | void | Promise<AdminActionResult | void>
}

export interface AdminObjectActionContext<T extends PgTable = PgTable> {
  id: string | number
  row: T['$inferSelect']
  db: AdminDatabase
  user: AdminActionUser
  /** Values from the action's `inputs` (strings, numbers or booleans). */
  input: Record<string, unknown>
  /** BetterAuth server instance (`useServerAuth()`), e.g. for `auth.api.banUser`. */
  auth: FrameworkAuth
  /** Incoming request headers (forward them to `auth.api.*` calls). */
  headers: Headers
  /** Headers to add to the response, e.g. `set-cookie` from `returnHeaders: true`. */
  responseHeaders: Headers
}

export interface AdminObjectActionResult extends AdminActionResult {
  /** Navigate the admin UI here afterwards (same-origin path). */
  redirect?: string
}

/** A button on the change form acting on one row (Django: object tools / change-form actions). */
export interface AdminObjectAction<T extends PgTable = PgTable> {
  name: string
  label: string
  icon?: string
  confirm?: boolean | string
  color?: AdminColor
  /** Collected in a modal before the handler runs. */
  inputs?: AdminActionInput[]
  /** Hide the button for some rows (e.g. "Unban" only for banned users). */
  visible?: (row: T['$inferSelect']) => boolean
  handler: (context: AdminObjectActionContext<T>) => AdminObjectActionResult | void | Promise<AdminObjectActionResult | void>
}

/** A change-form section (Django: `fieldsets`). */
export interface AdminFieldset<T extends PgTable = PgTable> {
  title: string
  description?: string
  fields: AdminField<T>[]
  /** Render as a collapsible section (Django's `collapse` class). */
  collapsible?: boolean
  /** Start collapsed; implies `collapsible`. */
  collapsed?: boolean
}

/**
 * Child rows edited on the parent's change form (Django: `TabularInline`).
 * Use `tabularInline(table, { ... })` to type-check `fkField`/`fields` against the child table.
 */
export interface AdminInline<C extends PgTable = PgTable> {
  table: C
  /** Child column pointing at the parent's primary key. */
  fkField: AdminField<C>
  /** Child fields to edit, in order. Default: every writable field except the FK. */
  fields?: AdminField<C>[]
  /** Blank rows to offer (Django: `extra`). Default 1. */
  extra?: number
  /** Section title. Default: the child's plural label. */
  label?: string
  /** Payload key; defaults to the child table name. */
  name?: string
}

/** Many-to-many through an explicit join table (Django: `ManyToManyField` + `filter_horizontal`). */
export interface AdminManyToMany<J extends PgTable = PgTable> {
  /** The join table. */
  through: J
  /** Join column pointing at this model. */
  sourceField: AdminField<J>
  /** Join column pointing at `target`. */
  targetField: AdminField<J>
  /** The related table; it must be registered with the admin. */
  target: PgTable
  label?: string
  name?: string
  help?: string
}

/** Typed `inlines` entry: field names are checked against the child table. */
export function tabularInline<C extends PgTable>(table: C, config: Omit<AdminInline<C>, 'table'>): AdminInline {
  return { ...config, table } as unknown as AdminInline
}

/** Typed `manyToMany` entry: field names are checked against the join table. */
export function manyToMany<J extends PgTable>(through: J, config: Omit<AdminManyToMany<J>, 'through'>): AdminManyToMany {
  return { ...config, through } as unknown as AdminManyToMany
}

export interface AdminModelConfig<T extends PgTable = PgTable> {
  /** URL segment, e.g. `/admin/<slug>`. Defaults to the SQL table name. */
  slug?: string
  /** Singular human label. Defaults to a title-cased table name. */
  label?: string
  /** Plural human label. Defaults to `label + "s"`. */
  labelPlural?: string
  /** Sidebar group (Django: app label). Defaults to the table-name prefix before `_`. */
  group?: string
  /** Columns shown in the list view (Django: `list_display`). Defaults to all non-excluded fields. */
  listDisplay?: AdminField<T>[]
  /** Fields matched with ILIKE by the list view search box (Django: `search_fields`). */
  searchFields?: AdminField<T>[]
  /** Default ordering; prefix with `-` for descending (Django: `ordering`). */
  ordering?: AdminOrdering<T>[]
  /** Shown but not editable in forms (Django: `readonly_fields`). */
  readonlyFields?: AdminField<T>[]
  /** Hidden from list and forms entirely (Django: `exclude`). */
  exclude?: AdminField<T>[]
  /** Field used to represent a row, e.g. in foreign-key selects (Django: `__str__`). */
  displayField?: AdminField<T>
  /** Page size for the list view (Django: `list_per_page`). */
  perPage?: number
  /** Iconify icon for navigation, e.g. `i-lucide-file-text`. Defaults to `i-lucide-table-2`. */
  icon?: string
  /** Help text rendered under each form field (Django: `help_text`). */
  help?: Partial<Record<AdminField<T>, string>>
  /**
   * Fill a field from another while creating, slugified (Django: `prepopulated_fields`).
   * @example { slug: 'title' }
   */
  prepopulatedFields?: Partial<Record<AdminField<T>, AdminField<T>>>
  /** Override the form widget inferred from the column type (Django: `formfield_overrides`). */
  widgets?: Partial<Record<AdminField<T>, AdminWidget>>
  /** Disable create/update/delete for this model (Django: `has_*_permission`). All default to `true`. */
  permissions?: Partial<AdminPermissions>
  /**
   * Extra permissions created for this model at startup (Django: `Meta.permissions`), checked with
   * `hasPerm(user, '<app>.<codename>')`.
   * @example ['publish_post', { codename: 'feature_post', name: 'Can feature posts' }]
   */
  customPermissions?: AdminCustomPermission[]
  /** Sidebar filters for boolean, enum, foreign-key, text and date fields (Django: `list_filter`). */
  listFilter?: AdminField<T>[]
  /** Date/timestamp field for the year → month → day drill-down (Django: `date_hierarchy`). */
  dateHierarchy?: AdminField<T>
  /** Bulk actions for the selected rows (Django: `actions`). */
  actions?: AdminAction[]
  /** Buttons on the change form acting on one row. */
  objectActions?: AdminObjectAction<T>[]
  /** Form field order (Django: `fields`). Fields not listed follow in table order. */
  fields?: AdminField<T>[]
  /** Group form fields into sections (Django: `fieldsets`). */
  fieldsets?: AdminFieldset<T>[]
  /** Child rows edited on this model's change form (Django: `inlines`). */
  inlines?: AdminInline[]
  /** Boolean, text and number columns editable directly in the list (Django: `list_editable`). */
  listEditable?: AdminField<T>[]
  /** Public URL of a row; adds "View on site" buttons (Django: `get_absolute_url` / `view_on_site`). */
  viewOnSite?: (row: T['$inferSelect']) => string | null | undefined
  /** Foreign keys edited with a searchable select (Django: `autocomplete_fields`). This is the default. */
  autocompleteFields?: AdminField<T>[]
  /** Foreign keys edited as a plain id input with a lookup link (Django: `raw_id_fields`). */
  rawIdFields?: AdminField<T>[]
  /** Many-to-many relations through join tables, edited with a multi-select. */
  manyToMany?: AdminManyToMany[]
}

export interface RegisteredAdminModel<T extends PgTable = PgTable> {
  slug: string
  tableName: string
  table: T
  config: Required<Pick<AdminModelConfig<T>, 'label' | 'labelPlural' | 'group' | 'perPage' | 'icon'>> &
    Omit<AdminModelConfig<T>, 'label' | 'labelPlural' | 'group' | 'perPage' | 'icon' | 'slug'>
}

const REGISTRY_KEY = Symbol.for('framework.admin.registry')

type Registry = Map<string, RegisteredAdminModel>

/** Stored on globalThis so duplicated module instances (HMR, multiple bundles) share one registry. */
function registry(): Registry {
  const g = globalThis as typeof globalThis & { [REGISTRY_KEY]?: Registry }
  return (g[REGISTRY_KEY] ??= new Map())
}

function humanize(value: string): string {
  return value
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .trim()
    .replace(/\b\w/g, c => c.toUpperCase())
}

/** Builds a registry entry (with defaults) without registering it. Used for unregistered inline tables. */
export function buildAdminEntry<T extends PgTable>(table: T, config: AdminModelConfig<T> = {}): RegisteredAdminModel<T> {
  const tableName = getTableName(table)
  const slug = config.slug ?? tableName
  // App label and model name, from the registered app labels (see `modelIdentity`).
  const { app, model } = modelIdentity(tableName)
  const label = config.label ?? humanize(model)

  return {
    slug,
    tableName,
    table,
    config: {
      ...config,
      label,
      labelPlural: config.labelPlural ?? `${label}s`,
      group: config.group ?? humanize(app),
      perPage: config.perPage ?? 25,
      icon: config.icon ?? 'i-lucide-table-2',
    },
  }
}

export function registerAdminModel<T extends PgTable>(
  table: T,
  config: AdminModelConfig<T> = {},
): RegisteredAdminModel<T> {
  const entry = buildAdminEntry(table, config)
  const { slug, tableName } = entry

  for (const action of [...(config.actions ?? []), ...(config.objectActions ?? [])]) {
    if (!/^[\w-]+$/.test(action.name)) {
      throw new Error(`[knit:admin] Action name "${action.name}" on "${slug}" must match /^[\\w-]+$/.`)
    }
  }

  const problems = adminConfigProblems(table, config as AdminModelConfig<PgTable>)
  if (problems.length) {
    getLogger('admin').warn(`registerAdminModel("${slug}"): ${problems.join('; ')}. These options are ignored.`)
  }

  const existing = registry().get(slug)
  // Same table re-registered (e.g. after a dev rebuild) simply replaces the entry.
  if (existing && existing.tableName !== tableName) {
    throw new Error(`[knit:admin] Slug "${slug}" is already registered for table "${existing.tableName}".`)
  }
  registry().set(slug, entry as unknown as RegisteredAdminModel)
  return entry
}

export function getAdminModels(): RegisteredAdminModel[] {
  return [...registry().values()]
}

export function getAdminModel(slug: string): RegisteredAdminModel | undefined {
  return registry().get(slug)
}
