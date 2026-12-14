/**
 * The admin registry. Layers call `registerAdminModel()` from their `admin.ts`;
 * the auto-admin engine reads the registry to build list/edit views and REST endpoints.
 */
import { getTableName } from 'drizzle-orm'
import type { PgDatabase, PgQueryResultHKT, PgTable } from 'drizzle-orm/pg-core'
import type { AdminActionInput, AdminCardSize, AdminColor, AdminCustomWidget, AdminPanelPosition, AdminPermissions, AdminWidget } from '../../../shared/admin'
import { modelIdentity, type KnitPermissionInput } from '../../../shared/auth'
import type { KnitAuth } from '../auth'
import type { ModelActor, ModelService } from '../models'
import { modelRegistry } from '../models/registry'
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

/**
 * What card loaders and computed columns receive: the signed-in admin, and database access that
 * respects their row-level policies (`objects`) or not (`db`).
 * @experimental
 */
export interface AdminRequestContext {
  /** The project's database (`useDB()`); row-level policies don't apply to it. */
  db: AdminDatabase
  /** The signed-in admin. */
  user: AdminActionUser
  /** The admin as a model actor, for `useModel(table).as(actor)`. */
  actor: ModelActor
  /** The model service acting as the admin: the table's row-level policy applies. */
  objects: <T extends PgTable>(table: T) => ModelService<T>
}

/**
 * A list column computed on the server for each row of the page, e.g. a count from another table.
 * It can't be sorted, filtered or edited in place, and the export leaves it out.
 * @experimental
 */
export interface AdminComputedColumn<T extends PgTable = PgTable> {
  /** Column key (letters, digits and `_`); must not be a field of the table. */
  name: string
  /** Column header. Default: the name, humanized. */
  label?: string
  /**
   * The cell's value for one row (excluded fields are absent). May be async; must return JSON
   * (numbers, strings, booleans, `null`, arrays, plain objects).
   */
  value: (row: T['$inferSelect'], context: AdminRequestContext) => unknown
  /** An `app/admin/` component that renders the value (gets `value`, `row` and `column`). Default: the value as text. */
  component?: string
}

/**
 * @internal Works out the computed columns of `rows`, at most `concurrency` rows at a time (a page
 * can hold 500 rows, and each value may query the database). Returns one `{ name: value }` object
 * per row, in order. A column that throws gets `null` and is reported to `onError`; `convert` runs
 * on each value (and counts as part of the column).
 */
export async function computeAdminColumns<R>(
  columns: readonly { name: string, value: (row: R, context: AdminRequestContext) => unknown }[],
  rows: readonly R[],
  context: AdminRequestContext,
  options: {
    concurrency?: number
    convert?: (value: unknown) => unknown
    onError?: (error: unknown, column: { name: string }, row: R) => void
  } = {},
): Promise<Record<string, unknown>[]> {
  const results: Record<string, unknown>[] = rows.map(() => ({}))
  const convert = options.convert ?? ((value: unknown) => value)
  let next = 0
  const worker = async (): Promise<void> => {
    while (next < rows.length) {
      const index = next++
      const row = rows[index] as R
      const values = results[index]!
      for (const column of columns) {
        try {
          values[column.name] = convert(await column.value(row, context))
        }
        catch (error) {
          values[column.name] = null
          options.onError?.(error, column, row)
        }
      }
    }
  }
  const workers = Math.max(1, Math.min(Math.floor(options.concurrency ?? 8), rows.length))
  await Promise.all(Array.from({ length: workers }, worker))
  return results
}

/**
 * A column of the list view: a field key, or a computed column.
 * @experimental
 */
export type AdminListColumn<T extends PgTable> = AdminField<T> | AdminComputedColumn<T>

/**
 * A panel on the edit page, rendered by an `app/admin/` component with `row`, `meta` and `refresh` props.
 * @experimental
 */
export interface AdminPanel {
  /** Component name without the `Admin` prefix: the file name in `app/admin/`. */
  component: string
  /**
   * The right-hand column, or under the form.
   * @default 'sidebar'
   */
  position?: AdminPanelPosition
  /** Card heading; without one the component renders its own frame. */
  title?: string
  /** Extra props for the component. */
  props?: Record<string, unknown>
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
  /** Singular human label. Defaults to the model's `verboseName` (`defineModelMeta`), else a title-cased table name. */
  label?: string
  /** Plural human label. Defaults to the model's `verboseNamePlural`, else `label + "s"`. */
  labelPlural?: string
  /** Sidebar group. Defaults to the table-name prefix before `_`. */
  group?: string
  /**
   * Columns shown in the list view: field names, and computed columns `{ name, label?, value(row, ctx), component? }`.
   * Defaults to the first six non-excluded fields.
   */
  listDisplay?: AdminListColumn<T>[]
  /** Fields matched with ILIKE by the list view search box. Defaults to the model's `searchFields` (`defineModelMeta`). */
  searchFields?: AdminField<T>[]
  /** Default ordering; prefix with `-` for descending. Defaults to the model's `ordering`, else newest first. */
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
  /**
   * `false`: the list never counts its rows. It shows previous and next instead of numbered
   * pages, and the dashboard shows Postgres' estimate. For tables where `count(*)` is too slow.
   * @default true
   */
  count?: boolean
  /**
   * A page of your own for adding rows, opened by the Add button instead of the generic form: for
   * a model the generic form can't create (users, which BetterAuth creates with a hashed
   * password). The button shows to users with the model's add permission; the generic create API
   * (`POST /api/_admin/<slug>`) stays as `permissions.create` says, so set that to `false` and
   * create the row in your page's own endpoint. A same-site path, e.g. `/admin/users/new`.
   * @experimental
   */
  addPage?: string
  /** Iconify icon for navigation, e.g. `i-lucide-file-text`. Defaults to `i-lucide-table-2`. */
  icon?: string
  /** Help text rendered under each form field. */
  help?: Partial<Record<AdminField<T>, string>>
  /**
   * Fill a field from another while creating, slugified.
   * @example { slug: 'title' }
   */
  prepopulatedFields?: Partial<Record<AdminField<T>, AdminField<T>>>
  /**
   * Override the form widget inferred from the column type: a built-in widget, or your own
   * component from a layer's `app/admin/` folder.
   * @example { body: 'textarea', color: { component: 'ColorPicker' } }
   */
  widgets?: Partial<Record<AdminField<T>, AdminWidget | AdminCustomWidget>>
  /**
   * The values a text field offers: it becomes a select in forms, the list and its filter. The
   * admin only offers them; to refuse any other value, add a validator in `defineModelMeta`.
   * @example { role: ['owner', 'admin', 'member'] }
   */
  choices?: Partial<Record<AdminField<T>, readonly string[]>>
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
  /** Your own components on the edit page of an existing row, beside or under the form. */
  panels?: AdminPanel[]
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
  config: Required<Pick<AdminModelConfig<T>, 'label' | 'labelPlural' | 'group' | 'perPage' | 'icon'>>
    & Omit<AdminModelConfig<T>, 'label' | 'labelPlural' | 'group' | 'perPage' | 'icon' | 'slug'>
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
  // Names come from the admin config, else from the model's `defineModelMeta`, else from the table
  // name. Read on use, not here: a layer may define the model's meta after registering it.
  const label = (): string => {
    const name = modelRegistry().metas.get(table)?.verboseName
    return config.label ?? (name ? capitalize(name) : humanize(model))
  }
  const labelPlural = (): string => {
    const plural = modelRegistry().metas.get(table)?.verboseNamePlural
    return config.labelPlural ?? (plural ? capitalize(plural) : `${label()}s`)
  }

  return {
    slug,
    tableName,
    table,
    config: Object.defineProperties({
      ...config,
      group: config.group ?? humanize(app),
      perPage: config.perPage ?? 25,
      icon: config.icon ?? 'i-lucide-table-2',
    }, {
      label: { get: label, enumerable: true },
      labelPlural: { get: labelPlural, enumerable: true },
    }) as RegisteredAdminModel<T>['config'],
  }
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1)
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

// --- Custom pages and dashboard cards ---

/**
 * Options for `registerAdminPage`.
 * @experimental
 */
export interface AdminPageConfig {
  /** Path under `/admin`: `'blog-insights'` for the page `app/pages/admin/blog-insights.vue`. */
  path: string
  /** Sidebar and command palette text. Translated by `knit.adminPages.<path key>` when the locale has it. */
  label: string
  /**
   * Iconify icon name.
   * @default 'i-lucide-file'
   */
  icon?: string
  /** Sidebar group, e.g. the group of your models (`'Blog'` for the app label `blog`). A new name adds a group. */
  group: string
  /** Show the link only to users with this permission (superusers have all). Check it in the page's endpoints too. */
  permission?: KnitPermissionInput
  /**
   * Position among the group's pages (lower first, then registration order).
   * @default 0
   */
  order?: number
}

/**
 * A page in the admin registry.
 * @experimental
 */
export interface RegisteredAdminPage extends AdminPageConfig {
  /** The normalised path (no leading `/` or `admin/`). */
  path: string
  /** The resolved icon. */
  icon: string
  /** The resolved order. */
  order: number
}

/**
 * Options for `registerDashboardCard`.
 * @experimental
 */
export interface AdminDashboardCard<D = unknown> {
  /** Identifier (letters, digits, `_` and `-`): its data is served at `GET /api/_admin/_cards/<name>`. */
  name: string
  /** Component name without the `Admin` prefix: the file name in `app/admin/`. It gets `data` and `refresh` props. */
  component: string
  /** Card heading. Translated by `knit.dashboardCards.<name>` when the locale has it. Without one the component renders its own frame. */
  title?: string
  /** Show the card, and serve its data, only to users with this permission. */
  permission?: KnitPermissionInput
  /**
   * Width on wide screens: a quarter (`sm`), half (`md`) or the whole row (`lg`).
   * @default 'sm'
   */
  size?: AdminCardSize
  /**
   * Position on the dashboard (lower first, then registration order).
   * @default 0
   */
  order?: number
  /** Extra props for the component. */
  props?: Record<string, unknown>
  /**
   * Loads the card's data on the server, as the signed-in admin. Return JSON. Use `objects(table)`
   * so the row-level policies apply.
   */
  data?: (context: AdminRequestContext) => D | Promise<D>
}

/**
 * A dashboard card in the admin registry.
 * @experimental
 */
export interface RegisteredDashboardCard extends AdminDashboardCard {
  /** The resolved size. */
  size: AdminCardSize
  /** The resolved order. */
  order: number
}

const PAGES_KEY = Symbol.for('knit.admin.pages')
const CARDS_KEY = Symbol.for('knit.admin.cards')

function pageRegistry(): Map<string, RegisteredAdminPage> {
  const g = globalThis as typeof globalThis & { [PAGES_KEY]?: Map<string, RegisteredAdminPage> }
  return (g[PAGES_KEY] ??= new Map())
}

function cardRegistry(): Map<string, RegisteredDashboardCard> {
  const g = globalThis as typeof globalThis & { [CARDS_KEY]?: Map<string, RegisteredDashboardCard> }
  return (g[CARDS_KEY] ??= new Map())
}

const PAGE_PATH = /^[a-z0-9][\w-]*(?:\/[a-z0-9][\w-]*)*$/i
const RESERVED_PAGES = new Set(['login', 'setup'])

/** Entries sorted by `order`, then registration order. */
function byOrder<E extends { order: number }>(entries: E[]): E[] {
  return entries
    .map((entry, index) => ({ entry, index }))
    .sort((a, b) => a.entry.order - b.entry.order || a.index - b.index)
    .map(e => e.entry)
}

/** `'/admin/blog-insights/'` → `'blog-insights'`. */
function normalizePagePath(path: string): string {
  return path.trim().replace(/^\/+/, '').replace(/^admin(?:\/|$)/, '').replace(/\/+$/, '')
}

/**
 * Adds a link to one of your own pages to the admin's sidebar and command palette. The page is an
 * ordinary Nuxt page at `app/pages/admin/<path>.vue` with `definePageMeta({ layout: 'admin' })`:
 * only admin users can open it. `permission` hides the link from users without it; check the
 * permission in the page's endpoints too (`requirePermission`). Call it from a layer's `admin.ts`.
 * Registering the same path again replaces the entry.
 *
 * @example
 * ```ts
 * registerAdminPage({ path: 'blog-insights', label: 'Insights', icon: 'i-lucide-chart-line', group: 'Blog', permission: 'blog.view_post' })
 * ```
 * @experimental
 */
export function registerAdminPage(config: AdminPageConfig): RegisteredAdminPage {
  const path = normalizePagePath(config.path)
  if (!PAGE_PATH.test(path) || RESERVED_PAGES.has(path)) {
    throw knitError('KNIT_E1405', `[knit:admin] Admin page path "${config.path}" is not valid: use letters, digits, "_", "-" and "/" (e.g. "blog-insights"), and not "login" or "setup".`)
  }
  const entry: RegisteredAdminPage = { ...config, path, icon: config.icon ?? 'i-lucide-file', order: config.order ?? 0 }
  pageRegistry().set(path, entry)
  return entry
}

/**
 * Every registered admin page, by `order`, then registration order.
 * @experimental
 */
export function getAdminPages(): RegisteredAdminPage[] {
  return byOrder([...pageRegistry().values()])
}

/**
 * Adds a card to the admin dashboard, above the model cards. The card is your own component from a
 * layer's `app/admin/` folder; it gets `data` (what `data()` returned, loaded from
 * `GET /api/_admin/_cards/<name>`) and `refresh` props. `permission` hides the card and refuses
 * its data to users without it. Call it from a layer's `admin.ts`. Registering the same name again
 * replaces the card.
 *
 * @example
 * ```ts
 * registerDashboardCard({
 *   name: 'blog-stats',
 *   component: 'BlogStatsCard', // app/admin/BlogStatsCard.vue
 *   title: 'Blog',
 *   size: 'md',
 *   permission: 'blog.view_post',
 *   data: async ({ objects }) => ({ posts: await objects(post).count() }),
 * })
 * ```
 * @experimental
 */
export function registerDashboardCard<D>(card: AdminDashboardCard<D>): RegisteredDashboardCard {
  if (!/^[\w-]+$/.test(card.name)) {
    throw knitError('KNIT_E1405', `[knit:admin] Dashboard card name "${card.name}" must match /^[\\w-]+$/.`)
  }
  const entry: RegisteredDashboardCard = { ...(card as AdminDashboardCard), size: card.size ?? 'sm', order: card.order ?? 0 }
  cardRegistry().set(card.name, entry)
  return entry
}

/**
 * Every registered dashboard card, in display order.
 * @experimental
 */
export function getDashboardCards(): RegisteredDashboardCard[] {
  return byOrder([...cardRegistry().values()])
}

/**
 * The dashboard card with this name, or `undefined`.
 * @experimental
 */
export function getDashboardCard(name: string): RegisteredDashboardCard | undefined {
  return cardRegistry().get(name)
}
