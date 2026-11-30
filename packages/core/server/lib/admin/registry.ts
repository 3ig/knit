/**
 * Django-style admin registry. Layers call `registerAdminModel()` from their `admin.ts`;
 * the auto-admin engine reads the registry to build list/edit views and REST endpoints.
 */
import { getTableName } from 'drizzle-orm'
import type { PgTable } from 'drizzle-orm/pg-core'
import type { AdminPermissions, AdminWidget } from '../../../shared/admin'

/** JS property names of a table's selected row (not SQL column names). */
export type AdminField<T extends PgTable> = Extract<keyof T['$inferSelect'], string>

export type AdminOrdering<T extends PgTable> = AdminField<T> | `-${AdminField<T>}`

/** Extra permission beyond view/add/change/delete, e.g. `'publish_post'` → `blog.publish_post`. */
export type AdminCustomPermission = string | { codename: string, name?: string }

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

export function registerAdminModel<T extends PgTable>(
  table: T,
  config: AdminModelConfig<T> = {},
): RegisteredAdminModel<T> {
  const tableName = getTableName(table)
  const slug = config.slug ?? tableName
  const [prefix, ...rest] = tableName.split('_')
  const baseName = rest.length ? rest.join('_') : tableName
  const label = config.label ?? humanize(baseName)

  const entry: RegisteredAdminModel<T> = {
    slug,
    tableName,
    table,
    config: {
      ...config,
      label,
      labelPlural: config.labelPlural ?? `${label}s`,
      group: config.group ?? humanize(rest.length ? prefix! : 'general'),
      perPage: config.perPage ?? 25,
      icon: config.icon ?? 'i-lucide-table-2',
    },
  }

  const existing = registry().get(slug)
  // Same table re-registered (e.g. after a dev rebuild) simply replaces the entry.
  if (existing && existing.tableName !== tableName) {
    throw new Error(`[framework:admin] Slug "${slug}" is already registered for table "${existing.tableName}".`)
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
