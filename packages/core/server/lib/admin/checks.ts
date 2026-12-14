/**
 * Static checks of an admin registration against its table. TypeScript catches these in typed code; the checks cover untyped edits, generated code
 * and agents, and run in `registerAdminModel()` (a warning) and `pnpm manage check` (an error).
 */
import { getTableColumns } from 'drizzle-orm'
import type { PgTable } from 'drizzle-orm/pg-core'
import { adminComponentName, type AdminWidget } from '../../../shared/admin'
import type { AdminModelConfig, RegisteredAdminModel, RegisteredAdminPage, RegisteredDashboardCard } from './registry'

const FIELD_LISTS = [
  'listDisplay', 'searchFields', 'readonlyFields', 'exclude', 'listFilter', 'fields', 'listEditable',
  'autocompleteFields', 'rawIdFields',
] as const
const FIELD_KEYS = ['help', 'widgets', 'prepopulatedFields', 'choices'] as const
/** Options a computed column can't appear in, and why. */
const NOT_FOR_COMPUTED: Partial<Record<string, string>> = {
  listEditable: 'can\'t be edited in place',
  ordering: 'can\'t be sorted',
  searchFields: 'can\'t be searched',
  listFilter: 'can\'t be filtered',
}
const WIDGETS = new Set<AdminWidget>(['text', 'textarea', 'number', 'boolean', 'datetime', 'date', 'select', 'relation', 'rawId', 'json', 'file'])
const PANEL_POSITIONS = new Set(['sidebar', 'below'])
const COLUMN_NAME = /^[A-Za-z_]\w*$/
/** The component that renders `app/admin/` components by name (`app/components/admin/Extension.vue`). */
const RENDERER_COMPONENT = 'AdminExtension'

const squash = (s: string): string => s.toLowerCase().replace(/_/g, '')
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const isName = (value: unknown): value is string => typeof value === 'string' && value.trim() !== ''

/** @internal Problems with field names in `config`, e.g. `listDisplay: unknown field "in_stock" (did you mean "inStock"?)`. */
export function adminConfigProblems<T extends PgTable>(table: T, config: AdminModelConfig<T>): string[] {
  const known = Object.keys(getTableColumns(table))
  const knownSet = new Set(known)
  const problems: string[] = []
  const c = config as Record<string, unknown>
  const computed = new Set(((c['listDisplay'] as unknown[] | undefined) ?? []).filter(isObject).map(column => String(column['name'])))
  const unknown = (option: string, field: string): void => {
    if (computed.has(field) && !knownSet.has(field)) {
      problems.push(`${option}: "${field}" is a computed column, which ${NOT_FOR_COMPUTED[option] ?? 'can only be used in listDisplay'}`)
      return
    }
    const guess = known.find(k => squash(k) === squash(field))
    problems.push(`${option}: unknown field "${field}"${guess ? ` (did you mean "${guess}"?)` : ''}`)
  }
  const checkList = (option: string, fields: readonly unknown[] | undefined): void => {
    for (const field of fields ?? []) {
      if (typeof field === 'string' && !knownSet.has(field)) unknown(option, field)
    }
  }

  for (const option of FIELD_LISTS) checkList(option, c[option] as readonly unknown[] | undefined)
  const addPage = c['addPage']
  if (addPage !== undefined && (typeof addPage !== 'string' || !addPage.startsWith('/') || addPage.startsWith('//') || addPage.includes('\\'))) {
    problems.push(`addPage: ${JSON.stringify(addPage)} is not a path on this site (start it with one "/", e.g. "/admin/users/new")`)
  }
  for (const option of FIELD_KEYS) checkList(option, Object.keys((c[option] as object | undefined) ?? {}))
  checkList('prepopulatedFields', Object.values(config.prepopulatedFields ?? {}) as string[])
  checkList('ordering', (config.ordering ?? []).map(o => String(o).replace(/^-/, '')))
  for (const option of ['displayField', 'dateHierarchy'] as const) {
    if (config[option] !== undefined) checkList(option, [config[option]])
  }
  for (const [i, fieldset] of (config.fieldsets ?? []).entries()) checkList(`fieldsets[${i}].fields`, fieldset.fields)

  // Computed list columns: `{ name, label?, value, component? }`.
  const seen = new Set<string>()
  for (const column of ((c['listDisplay'] as unknown[] | undefined) ?? []).filter(isObject)) {
    const name = column['name']
    if (typeof name !== 'string' || !COLUMN_NAME.test(name)) {
      problems.push(`listDisplay: computed column name ${JSON.stringify(name)} must be letters, digits and _`)
      continue
    }
    if (knownSet.has(name)) problems.push(`listDisplay: computed column "${name}" has the name of a field; give it another name`)
    if (seen.has(name)) problems.push(`listDisplay: computed column "${name}" is listed twice`)
    seen.add(name)
    if (typeof column['value'] !== 'function') problems.push(`listDisplay: computed column "${name}" needs a value(row, context) function`)
    if (column['component'] !== undefined && !isName(column['component'])) problems.push(`listDisplay: computed column "${name}" has an empty component name`)
  }

  // Widgets: a built-in name, or `{ component, props?, cell? }`.
  for (const [field, widget] of Object.entries((c['widgets'] as Record<string, unknown> | undefined) ?? {})) {
    if (typeof widget === 'string') {
      if (!WIDGETS.has(widget as AdminWidget)) problems.push(`widgets.${field}: unknown widget "${widget}" (use one of ${[...WIDGETS].join(', ')}, or { component: 'Name' })`)
    }
    else if (!isObject(widget) || !isName(widget['component'])) {
      problems.push(`widgets.${field}: a custom widget needs a component name, e.g. { component: 'ColorPicker' }`)
    }
    else if (widget['cell'] !== undefined && widget['cell'] !== false && !isName(widget['cell'])) {
      problems.push(`widgets.${field}: cell must be a component name or false`)
    }
  }

  // Choices: a non-empty list of strings per field.
  for (const [field, values] of Object.entries((c['choices'] as Record<string, unknown> | undefined) ?? {})) {
    if (!Array.isArray(values) || !values.length || values.some(value => typeof value !== 'string')) {
      problems.push(`choices.${field}: must be a non-empty list of strings, e.g. ['draft', 'published']`)
    }
  }

  // Edit-page panels: `{ component, position?, title? }`.
  for (const [i, panel] of ((c['panels'] as unknown[] | undefined) ?? []).entries()) {
    if (!isObject(panel) || !isName(panel['component'])) {
      problems.push(`panels[${i}]: needs a component name`)
      continue
    }
    if (panel['position'] !== undefined && !PANEL_POSITIONS.has(String(panel['position']))) {
      problems.push(`panels[${i}]: position must be "sidebar" or "below"`)
    }
  }
  return problems
}

/** @internal Where an `app/admin/` component is used, for `pnpm manage check`. */
export interface AdminComponentReference {
  /** The registration that uses it, e.g. `Admin "blog_post" widgets.body`. */
  where: string
  /** The component name as written (without the `Admin` prefix). */
  component: string
}

/** @internal Every `app/admin/` component that admin registrations name: widgets, computed columns, panels and dashboard cards. */
export function adminComponentReferences(models: readonly RegisteredAdminModel[], cards: readonly RegisteredDashboardCard[]): AdminComponentReference[] {
  const refs: AdminComponentReference[] = []
  const add = (where: string, component: unknown): void => {
    if (isName(component)) refs.push({ where, component })
  }
  for (const model of models) {
    const where = `Admin "${model.slug}"`
    for (const [field, widget] of Object.entries((model.config.widgets ?? {}) as Record<string, unknown>)) {
      if (!isObject(widget)) continue
      add(`${where} widgets.${field}`, widget['component'])
      if (widget['cell'] !== false) add(`${where} widgets.${field}.cell`, widget['cell'])
    }
    for (const column of (model.config.listDisplay ?? []) as unknown[]) {
      if (isObject(column)) add(`${where} listDisplay "${String(column['name'])}"`, column['component'])
    }
    for (const [i, panel] of (model.config.panels ?? []).entries()) add(`${where} panels[${i}]`, panel.component)
  }
  for (const card of cards) add(`Dashboard card "${card.name}"`, card.component)
  return refs
}

/**
 * @internal
 * References to components that no layer provides: `available` are the registered names
 * (`AdminColorPicker`) of every layer's `app/admin/*.vue`.
 */
export function missingAdminComponents(references: readonly AdminComponentReference[], available: Iterable<string>): string[] {
  const names = new Set(available)
  return references
    .filter(ref => !names.has(adminComponentName(ref.component)))
    .map(ref => `${ref.where}: component "${ref.component}" not found (expected app/admin/${ref.component.replace(/^Admin(?=[A-Z0-9])/, '')}.vue in a layer, registered as <${adminComponentName(ref.component)}>)`)
}

/** @internal An `app/admin/` component file and the name it is registered under (`discoverAdminComponents`). */
export interface AdminComponentFile {
  /** The registered name, e.g. `AdminColorPicker`. */
  name: string
  /** The file, as it should be printed. */
  path: string
}

/**
 * @internal
 * `app/admin/` components registered under a name that one of the admin's own components
 * (`app/components/admin/*`, e.g. `<AdminExtension>`, `<AdminNavbar>`) already has: one of the two
 * would replace the other on every admin page. `taken`: the names from `componentsAdminDirNames`.
 */
export function adminComponentClashes(components: readonly AdminComponentFile[], taken: Iterable<string>): string[] {
  const names = new Set(taken)
  return components
    .filter(component => names.has(component.name))
    .map(component => `${component.path} is registered as <${component.name}>, the name of one of the admin's own components (app/components/admin/${component.name.replace(/^Admin/, '')}.vue): it would replace that component on every admin page`)
}

/**
 * @internal
 * References (widgets, computed columns, panels, dashboard cards) that name one of the admin's own
 * components instead of an `app/admin/` one. `Extension` is the plainest case: `<AdminExtension>`
 * is the component that renders extensions, so it would render itself. `taken`: as for
 * `adminComponentClashes`.
 */
export function reservedAdminComponentReferences(references: readonly AdminComponentReference[], taken: Iterable<string>): string[] {
  const names = new Set([RENDERER_COMPONENT, ...taken])
  return references
    .filter(ref => names.has(adminComponentName(ref.component)))
    .map((ref) => {
      const name = adminComponentName(ref.component)
      return name === RENDERER_COMPONENT
        ? `${ref.where}: component "${ref.component}" is <${name}>, the component that renders extensions (it would render itself). Give your component another name`
        : `${ref.where}: component "${ref.component}" is <${name}>, one of the admin's own components. Give your component another name`
    })
}

/** @internal Custom pages whose path would hide a model's pages (`/admin/<slug>`). */
export function adminPageProblems(pages: readonly RegisteredAdminPage[], models: readonly RegisteredAdminModel[]): string[] {
  const slugs = new Set(models.map(m => m.slug))
  return pages
    .filter(page => slugs.has(page.path.split('/')[0]!))
    .map(page => `Admin page "${page.path}" starts with the model slug "${page.path.split('/')[0]}"; its page would hide the model's list. Choose another path`)
}
