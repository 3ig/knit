/**
 * Public resource API contract (`#knit/resources-types`), shared by the server
 * (`defineResource`, `/api/r/**`) and the client (`useResource`, `<KnitModelForm>`).
 * Pure code only: form conversion helpers live here so both sides agree on value shapes.
 */
import type { AdminFieldMeta, AdminValidationIssue } from './admin'

/** Default URL prefix of the generated endpoints (override with `knitResources.prefix`). */
export const DEFAULT_RESOURCE_PREFIX = '/api/r'

/** The five resource actions. */
export const RESOURCE_ACTIONS = ['list', 'retrieve', 'create', 'update', 'delete'] as const
/** One of the five resource actions: `list`, `retrieve`, `create`, `update`, `delete`. */
export type ResourceAction = (typeof RESOURCE_ACTIONS)[number]

/** Built-in permission levels; anything else containing a dot is a permission (`blog.add_comment`). */
export const RESOURCE_LEVELS = ['public', 'authenticated', 'staff', 'superuser'] as const
/** A built-in permission level: `public`, `authenticated`, `staff` or `superuser`. */
export type ResourceLevel = (typeof RESOURCE_LEVELS)[number]

/** Query parameters with a fixed meaning on list endpoints; every other key is a filter. */
export const RESOURCE_RESERVED_PARAMS = ['page', 'perPage', 'q', 'sort', 'cursor'] as const

/** One form field of a resource: the admin's field metadata plus where FK options come from. */
export interface ResourceFieldMeta extends AdminFieldMeta {
  /** `GET` URL returning `{ value, label }[]` for relation fields (`?q=`, `?ids=`, `?limit=`). */
  choicesUrl?: string | undefined
}

/** `GET <prefix>/<slug>/_schema`: form metadata and the current user's permissions. */
export interface ResourceSchema {
  /** URL segment of the resource. */
  slug: string
  /** Singular label. */
  label: string
  /** Plural label. */
  labelPlural: string
  /** Primary key field. */
  primaryKey: string
  /** Field used to label rows in `_choices`. */
  displayField: string
  /** Visible fields in order (readonly ones included, flagged `readonly`). */
  fields: ResourceFieldMeta[]
  /**
   * What the current user may do. Row-level rules (functions that look at `ctx.row`) are
   * evaluated without a row here, so treat `update`/`delete` as "possible for some rows".
   */
  permissions: Record<ResourceAction, boolean>
  /** Fields matched by `?q=`. */
  searchFields: string[]
  /** Fields usable as list filters. */
  filterFields: string[]
  /** Fields allowed in `?sort=`. */
  orderingFields: string[]
  /** Default order (`-field` for descending). */
  ordering: string[]
  /** Default page size. */
  perPage: number
  /** Largest `?perPage=` honoured. */
  maxPerPage: number
  /** `page`: numbered pages, and cursor pages with `?cursor=`; `cursor`: cursor pages only. */
  pagination: 'page' | 'cursor'
  /** Absolute paths of the list endpoint and this schema. */
  endpoints: { list: string, schema: string }
}

/** `GET <prefix>/<slug>`: one page of serialized rows. */
export interface ResourcePage<TItem = Record<string, unknown>> {
  /** The rows on this page. */
  items: TItem[]
  /** Number of matching rows across all pages. */
  total: number
  /** Current page, starting at 1. */
  page: number
  /** Page size. */
  perPage: number
  /** Number of pages. */
  pages: number
}

/**
 * `GET <prefix>/<slug>?cursor=`: one page of serialized rows by cursor. Nothing is counted, so
 * there is no total; ask for the next page with `?cursor=<next>` until `next` is `null`.
 * @experimental
 */
export interface ResourceCursorPage<TItem = Record<string, unknown>> {
  /** The rows on this page. */
  items: TItem[]
  /** The cursor of the next page; `null` on the last page. */
  next: string | null
  /** Page size. */
  perPage: number
}

/** `GET <prefix>`: the resource index. */
export interface ResourceIndexEntry {
  /** URL segment of the resource. */
  slug: string
  /** Singular label. */
  label: string
  /** Plural label. */
  labelPlural: string
  /** URL of the list endpoint. */
  url: string
  /** URL of the `_schema` endpoint. */
  schema: string
}

/** `GET <prefix>`: every resource plus the OpenAPI and docs URLs. */
export interface ResourceIndex {
  /** One entry per registered resource. */
  resources: ResourceIndexEntry[]
  /** URL of the OpenAPI document. */
  openapi: string
  /** URL of the HTML reference. */
  docs: string
}

/** A `{ value, label }` option returned by `_choices` (same shape as the admin's). */
export interface ResourceChoice {
  /** The foreign key value. */
  value: string | number
  /** Text shown for the option. */
  label: string
}

/** One validation problem in a 422 response: `{ path, message }`. */
export type ResourceValidationIssue = AdminValidationIssue

/** Joins the prefix and path segments: `resourceUrl('/api/r', 'comments', 3)` → `/api/r/comments/3`. */
export function resourceUrl(prefix: string, ...segments: (string | number)[]): string {
  const base = prefix.replace(/\/+$/, '')
  return [base, ...segments.map(s => encodeURIComponent(String(s)))].join('/')
}

// ---------------------------------------------------------------------------------------------
// UI strings of <KnitFieldInput> / <KnitModelForm>. Kept in one object per component so they
// can be passed through i18n (`:labels="{ submit: t('comments.post') }"`).
// ---------------------------------------------------------------------------------------------

/** `{label}` is replaced by the field label (lower case). */
export interface KnitFieldInputLabels {
  /** Placeholder of a select or relation input. */
  select: string
  /** Placeholder of the relation search box. */
  search: string
  /** Shown when a relation search finds nothing. */
  noMatches: string
  /** Shown when a raw-id field points at a missing row. */
  notFound: string
  /** Placeholder of a raw-id input. */
  idPlaceholder: string
  /** Label of the raw-id lookup button. */
  lookup: string
}

/** Default (English) UI strings of `<KnitFieldInput>`. */
export const KNIT_FIELD_INPUT_LABELS: KnitFieldInputLabels = {
  select: 'Select {label}…',
  search: 'Search…',
  noMatches: 'No matches',
  notFound: 'Not found',
  idPlaceholder: '{label} id',
  lookup: 'Look up {label}',
}

/** UI strings of `<KnitModelForm>`; pass translated strings through its `labels` prop. */
export interface KnitModelFormLabels {
  /** Submit button when creating. */
  create: string
  /** Submit button when editing. */
  save: string
  /** Cancel button (with `cancelable`). */
  cancel: string
  /** Shown while the schema loads. */
  loading: string
  /** Toast/alert title after a failed save. */
  error: string
  /** Shown when the user may not create/update. */
  forbidden: string
}

/** Default (English) UI strings of `<KnitModelForm>`. */
export const KNIT_MODEL_FORM_LABELS: KnitModelFormLabels = {
  create: 'Create',
  save: 'Save',
  cancel: 'Cancel',
  loading: 'Loading…',
  error: 'Could not save',
  forbidden: 'You do not have permission to do this.',
}

// ---------------------------------------------------------------------------------------------
// Form helpers, used by <KnitModelForm>.
// ---------------------------------------------------------------------------------------------

const pad = (n: number): string => String(n).padStart(2, '0')

/** ISO string → `YYYY-MM-DDTHH:mm` in local time (for `<input type="datetime-local">`). */
function toLocalDateTime(value: unknown): string {
  if (!value) return ''
  const d = new Date(String(value))
  if (Number.isNaN(d.getTime())) return ''
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** A row value from the API → the value a form widget edits. */
export function resourceToFormValue(field: AdminFieldMeta, value: unknown): unknown {
  switch (field.widget) {
    case 'datetime':
      return toLocalDateTime(value)
    case 'date':
      return value ? String(value).slice(0, 10) : ''
    case 'json':
      return value === null || value === undefined ? '' : JSON.stringify(value, null, 2)
    case 'boolean':
      return Boolean(value)
    default:
      return value ?? (field.nullable ? null : '')
  }
}

function isBlank(value: unknown): boolean {
  return value === null || value === undefined || value === ''
}

/** A form widget value → the JSON value sent to the API, or an issue (`undefined` = omit). */
export function resourceFromFormValue(
  field: AdminFieldMeta,
  value: unknown,
): { value?: unknown, issue?: string } {
  if (field.widget === 'boolean') return { value: Boolean(value) }
  // Blank: omit so database defaults apply; send null to clear nullable fields.
  if (isBlank(value)) return field.nullable ? { value: null } : {}
  switch (field.widget) {
    case 'datetime': {
      const d = new Date(String(value))
      return Number.isNaN(d.getTime()) ? { issue: 'Invalid date/time.' } : { value: d.toISOString() }
    }
    case 'json':
      try {
        return { value: JSON.parse(String(value)) }
      }
      catch {
        return { issue: 'Invalid JSON.' }
      }
    case 'number':
      return { value: Number(value) }
    default:
      return { value }
  }
}

interface FetchErrorLike {
  statusCode?: number
  statusMessage?: string
  data?: { statusCode?: number, statusMessage?: string, message?: string, data?: { issues?: ResourceValidationIssue[] } }
}

/** Status, field issues and a human message from an `$fetch` error (422 → `issues`). */
export function resourceParseError(error: unknown): { status: number, issues: ResourceValidationIssue[], message: string } {
  const e = (error ?? {}) as FetchErrorLike
  return {
    status: e.statusCode ?? e.data?.statusCode ?? 500,
    issues: e.data?.data?.issues ?? [],
    message: e.data?.statusMessage ?? e.data?.message ?? e.statusMessage ?? 'Something went wrong.',
  }
}
