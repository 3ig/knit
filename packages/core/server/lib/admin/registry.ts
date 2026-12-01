/**
 * The admin registry. Layers call `registerAdminModel()` from their `admin.ts`;
 * the auto-admin engine reads the registry to build list/edit views and REST endpoints.
 */
import { getTableName } from 'drizzle-orm'
import type { PgDatabase, PgQueryResultHKT, PgTable } from 'drizzle-orm/pg-core'
import type { AdminActionInput, AdminColor, AdminPermissions, AdminWidget } from '../../../shared/admin'
import { modelIdentity } from '../../../shared/auth'
import type { KnitAuth } from '../auth'
import { getLogger } from '../logger'
import { adminConfigProblems } from './checks'
import { knitError } from '../../../shared/errors'

/** JS property names of a table's selected row (not SQL column names). */
export type AdminField<T extends PgTable> = Extract<keyof T['$inferSelect'], string>

/** A field name for ascending order, or `-field` for descending. */
export type AdminOrdering<T extends PgTable> = AdminField<T> | `-${AdminField<T>}`

/** Extra permission beyond view/add/change/delete, e.g. `'publish_post'` → `blog.publish_post`. */
export type AdminCustomPermission = string | { codename: string, name?: string }
/** The signed-in admin running an action. */
export interface AdminActionUser {
  /** User id. */
  id: string
  /** Email address. */
  email: string
  /** Display name. */
  name: string
  /** Better Auth role string (`admin`, `staff`, …). */
  role?: string | null
}

/** Drizzle database handed to action handlers (the project's `useDB()` instance). */
export type AdminDatabase = PgDatabase<PgQueryResultHKT, Record<string, unknown>>

/** Throw from an action handler to show `message` to the admin (HTTP 400) instead of a server error. */
export class AdminActionError extends Error {
  override name = 'AdminActionError'
}

/** What a bulk action handler may return. */
export interface AdminActionResult {
  /** Shown as a toast and stored in the history entry. */
  message?: string
  /**
   * Values for a translated toast: the admin shows `knit.models.<slug>.actions.<name>.done` (or
   * `.objectActions.`) from the active language's messages when it exists, with these values
   * (`count` picks the plural form), and `message` otherwise. Bulk actions get `count` (the rows
   * acted on) by default.
   * @example return { message: `Published ${n} posts`, params: { count: n } }
   */
  params?: Record<string, string | number>
  /** Another translation under the action's key than `done`, e.g. `donePermanent`. */
  key?: string
}

/** What a bulk action handler receives. */
export interface AdminActionContext {
  /** Primary keys of the selected rows. */
  ids: (string | number)[]
  /** The project's database (`useDB()`). */
  db: AdminDatabase
  /** The admin running the action. */
  user: AdminActionUser
}

/** A list-view action for the selected rows. */
export interface AdminAction {
  /** URL-safe identifier: `POST /api/_admin/:model/_actions/:name`. */
  name: string
  /** Menu label, e.g. `Publish selected`. */
  label: string
  /** Iconify icon name, e.g. `i-lucide-send`. */
  icon?: string
  /** Ask before running; a string replaces the default confirmation text. */
  confirm?: boolean | string
  /** Button color. */
  color?: AdminColor
  /**
   * Runs the action. Return `{ message }` to show a toast; throw `AdminActionError` to show an
   * error. The run is recorded in the admin history.
   */
  handler: (context: AdminActionContext) => AdminActionResult | void | Promise<AdminActionResult | void>
}

/** What an object action handler receives. */
export interface AdminObjectActionContext<T extends PgTable = PgTable> {
  /** Primary key of the row. */
  id: string | number
  /** The row, as stored. */
  row: T['$inferSelect']
  /** The project's database (`useDB()`). */
  db: AdminDatabase
  /** The admin running the action. */
  user: AdminActionUser
  /** Values from the action's `inputs` (strings, numbers or booleans). */
  input: Record<string, unknown>
  /** BetterAuth server instance (`useServerAuth()`), e.g. for `auth.api.banUser`. */
  auth: KnitAuth
  /** Incoming request headers (forward them to `auth.api.*` calls). */
  headers: Headers
  /** Headers to add to the response, e.g. `set-cookie` from `returnHeaders: true`. */
  responseHeaders: Headers
}

/** What an object action handler may return. */
export interface AdminObjectActionResult extends AdminActionResult {
  /** Navigate the admin UI here afterwards (same-origin path). */
  redirect?: string
}

/** A button on the change form acting on one row. */
export interface AdminObjectAction<T extends PgTable = PgTable> {
  /** URL-safe identifier (letters, digits, `_` and `-`). */
  name: string
  /** Button label. */
  label: string
  /** Iconify icon name, e.g. `i-lucide-ban`. */
  icon?: string
  /** Ask before running; a string replaces the default confirmation text. */
  confirm?: boolean | string
  /** Button color. */
  color?: AdminColor
  /** Collected in a modal before the handler runs. */
  inputs?: AdminActionInput[]
  /** Hide the button for some rows (e.g. "Unban" only for banned users). */
  visible?: (row: T['$inferSelect']) => boolean
  /**
   * Runs the action. Return `{ message }` for a toast and `{ redirect }` to navigate; throw
   * `AdminActionError` to show an error.
   */
  handler: (context: AdminObjectActionContext<T>) => AdminObjectActionResult | void | Promise<AdminObjectActionResult | void>
}

/** A change-form section. */
export interface AdminFieldset<T extends PgTable = PgTable> {
  /** Section heading. */
  title: string
  /** Text shown under the heading. */
  description?: string
  /** Fields in this section, in order. */
  fields: AdminField<T>[]
  /** Render as a collapsible section. */
  collapsible?: boolean
  /** Start collapsed; implies `collapsible`. */
  collapsed?: boolean
}

/**
 * Child rows edited on the parent's change form.
 * Use `tabularInline(table, { ... })` to type-check `fkField`/`fields` against the child table.
 */
export interface AdminInline<C extends PgTable = PgTable> {
  /** The child table. */
  table: C
  /** Child column pointing at the parent's primary key. */
  fkField: AdminField<C>
  /** Child fields to edit, in order. Default: every writable field except the FK. */
  fields?: AdminField<C>[]
  /**
   * Blank rows to offer.
   * @default 1
   */
  extra?: number
  /** Section title. Default: the child's plural label. */
  label?: string
  /** Payload key; defaults to the child table name. */
  name?: string
}

/** Many-to-many through an explicit join table. */
export interface AdminManyToMany<J extends PgTable = PgTable> {
  /** The join table. */
  through: J
  /** Join column pointing at this model. */
  sourceField: AdminField<J>
  /** Join column pointing at `target`. */
  targetField: AdminField<J>
  /** The related table; it must be registered with the admin. */
  target: PgTable
  /** Field label on the form. Default: the target's plural label. */
  label?: string
  /** Payload key. Default: the join table name. */
  name?: string
  /** Help text under the field. */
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

/** Options for `registerAdminModel`. Field names are type-checked against the table. */
export interface AdminModelConfig<T extends PgTable = PgTable> {
  /** URL segment, e.g. `/admin/<slug>`. Defaults to the SQL table name. */
  slug?: string
  /** Singular human label. Defaults to a title-cased table name. */
  label?: string
  /** Plural human label. Defaults to `label + "s"`. */
  labelPlural?: string
  /** Sidebar group. Defaults to the table-name prefix before `_`. */
  group?: string
  /** Columns shown in the list view. Defaults to all non-excluded fields. */
  listDisplay?: AdminField<T>[]
  /** Fields matched with ILIKE by the list view search box. */
  searchFields?: AdminField<T>[]
  /** Default ordering; prefix with `-` for descending. */
  ordering?: AdminOrdering<T>[]
  /** Shown but not editable in forms. */
  readonlyFields?: AdminField<T>[]
  /** Hidden from list and forms entirely. */
  exclude?: AdminField<T>[]
  /** Field used to represent a row, e.g. in foreign-key selects. */
  displayField?: AdminField<T>
  /**
   * Page size for the list view.
   * @default 25
   */
  perPage?: number
  /** Iconify icon for navigation, e.g. `i-lucide-file-text`. Defaults to `i-lucide-table-2`. */
  icon?: string
  /** Help text rendered under each form field. */
  help?: Partial<Record<AdminField<T>, string>>
  /**
   * Fill a field from another while creating, slugified.
   * @example { slug: 'title' }
   */
  prepopulatedFields?: Partial<Record<AdminField<T>, AdminField<T>>>
  /** Override the form widget inferred from the column type. */
  widgets?: Partial<Record<AdminField<T>, AdminWidget>>
  /** Disable create/update/delete for this model. All default to `true`. */
  permissions?: Partial<AdminPermissions>
  /**
   * Extra permissions created for this model at startup, checked with
   * `hasPerm(user, '<app>.<codename>')`.
   * @example ['publish_post', { codename: 'feature_post', name: 'Can feature posts' }]
   */
  customPermissions?: AdminCustomPermission[]
  /** Sidebar filters for boolean, enum, foreign-key, text and date fields. */
  listFilter?: AdminField<T>[]
  /** Date/timestamp field for the year → month → day drill-down. */
  dateHierarchy?: AdminField<T>
  /** Bulk actions for the selected rows. */
  actions?: AdminAction[]
  /** Buttons on the change form acting on one row. */
  objectActions?: AdminObjectAction<T>[]
  /** Form field order. Fields not listed follow in table order. */
  fields?: AdminField<T>[]
  /** Group form fields into sections. */
  fieldsets?: AdminFieldset<T>[]
  /** Child rows edited on this model's change form. */
  inlines?: AdminInline[]
  /** Boolean, text and number columns editable directly in the list. */
  listEditable?: AdminField<T>[]
  /** Public URL of a row; adds "View on site" buttons. */
  viewOnSite?: (row: T['$inferSelect']) => string | null | undefined
  /** Foreign keys edited with a searchable select. This is the default. */
  autocompleteFields?: AdminField<T>[]
  /** Foreign keys edited as a plain id input with a lookup link. */
  rawIdFields?: AdminField<T>[]
  /** Many-to-many relations through join tables, edited with a multi-select. */
  manyToMany?: AdminManyToMany[]
}

/** A model in the admin registry: its table plus the config with defaults filled in. */
export interface RegisteredAdminModel<T extends PgTable = PgTable> {
  /** URL segment (`/admin/<slug>`). */
  slug: string
  /** SQL table name. */
  tableName: string
  /** The Drizzle table. */
  table: T
  /** The registered config, with `label`, `labelPlural`, `group`, `perPage` and `icon` resolved. */
  config: Required<Pick<AdminModelConfig<T>, 'label' | 'labelPlural' | 'group' | 'perPage' | 'icon'>> &
    Omit<AdminModelConfig<T>, 'label' | 'labelPlural' | 'group' | 'perPage' | 'icon' | 'slug'>
}

const REGISTRY_KEY = Symbol.for('knit.admin.registry')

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

/** @internal Builds a registry entry (with defaults) without registering it. Used for unregistered inline tables. */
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

/**
 * Adds a table to the admin: list, change form and REST endpoints under `/api/_admin/<slug>`.
 * Call it from a layer's `admin.ts`. Registering the same table again replaces its entry; a
 * slug taken by another table throws. Options that don't fit the table are logged and ignored.
 *
 * @signature registerAdminModel(table, config?: AdminModelConfig<typeof table>): RegisteredAdminModel<typeof table>
 * @example
 * ```ts
 * registerAdminModel(post, {
 *   listDisplay: ['title', 'published', 'createdAt'],
 *   searchFields: ['title', 'body'],
 *   ordering: ['-createdAt'],
 *   prepopulatedFields: { slug: 'title' },
 *   customPermissions: ['publish_post'],
 * })
 * ```
 */
export function registerAdminModel<T extends PgTable>(
  table: T,
  config: AdminModelConfig<T> = {},
): RegisteredAdminModel<T> {
  const entry = buildAdminEntry(table, config)
  const { slug, tableName } = entry

  for (const action of [...(config.actions ?? []), ...(config.objectActions ?? [])]) {
    if (!/^[\w-]+$/.test(action.name)) {
      throw knitError('KNIT_E1403', `[knit:admin] Action name "${action.name}" on "${slug}" must match /^[\\w-]+$/.`)
    }
  }

  const problems = adminConfigProblems(table, config)
  if (problems.length) {
    getLogger('admin').warn(`registerAdminModel("${slug}"): ${problems.join('; ')}. These options are ignored.`)
  }

  const existing = registry().get(slug)
  // Same table re-registered (e.g. after a dev rebuild) simply replaces the entry.
  if (existing && existing.tableName !== tableName) {
    throw knitError('KNIT_E1404', `[knit:admin] Slug "${slug}" is already registered for table "${existing.tableName}".`)
  }
  registry().set(slug, entry as unknown as RegisteredAdminModel)
  return entry
}

/** Every registered admin model, in registration order. */
export function getAdminModels(): RegisteredAdminModel[] {
  return [...registry().values()]
}

/** The registered admin model with this slug, or `undefined`. */
export function getAdminModel(slug: string): RegisteredAdminModel | undefined {
  return registry().get(slug)
}
