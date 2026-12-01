/**
 * Admin metadata contract shared by the Nitro endpoints and the `/admin` UI.
 */

export type AdminWidget =
  | 'text'
  | 'textarea'
  | 'number'
  | 'boolean'
  | 'datetime'
  | 'date'
  | 'select'
  | 'relation'
  | 'rawId'
  | 'json'
  | 'file'

/** Semantic Nuxt UI colors usable for admin buttons. */
export type AdminColor = 'primary' | 'secondary' | 'success' | 'info' | 'warning' | 'error' | 'neutral'

export interface AdminRelationMeta {
  /** Admin slug of the referenced model, or `null` if it isn't registered. */
  model: string | null
  /** SQL name of the referenced table. */
  table: string
  /** The foreign-key column holds numbers (vs. strings). */
  numeric: boolean
}

export interface AdminFieldMeta {
  /** JS property name on the row. */
  key: string
  /** SQL column name. */
  column: string
  label: string
  widget: AdminWidget
  /** Must be supplied on create. */
  required: boolean
  nullable: boolean
  readonly: boolean
  primary: boolean
  maxLength?: number | undefined
  enumValues?: string[] | undefined
  relation?: AdminRelationMeta | undefined
  /** Help text shown under the form field (config `help`). */
  help?: string | undefined
  /** Auto-fill this field from another field while creating (config `prepopulatedFields`). */
  prepopulateFrom?: string | undefined
}

export type AdminFilterType = 'boolean' | 'choices' | 'relation' | 'values' | 'date'

/** A `listFilter` entry, resolved for the UI. */
export interface AdminFilterMeta {
  field: string
  label: string
  type: AdminFilterType
  /** Static options (`boolean` and `choices`). Relation options come from the target's `_choices`. */
  options?: AdminChoice[]
  /** Target model slug for `relation` filters. */
  relationModel?: string
  /** Offer an "is empty" option. */
  nullable: boolean
}

export interface AdminActionMeta {
  name: string
  label: string
  icon?: string | undefined
  color: AdminColor
  /** Confirmation text; `undefined` runs the action immediately. */
  confirm?: string | undefined
}

export type AdminActionInputType = 'text' | 'password' | 'textarea' | 'number' | 'boolean' | 'datetime'

/** An input collected (in a modal) before running an object action. */
export interface AdminActionInput {
  key: string
  label: string
  type: AdminActionInputType
  required?: boolean
  help?: string
  placeholder?: string
  /** Minimum length for text/password inputs. */
  minLength?: number
}

export interface AdminObjectActionMeta extends AdminActionMeta {
  inputs: AdminActionInput[]
}

export interface AdminFieldsetMeta {
  title: string
  description?: string | undefined
  fields: string[]
  collapsible: boolean
  /** Starts collapsed (only with `collapsible`). */
  collapsed: boolean
}

export interface AdminInlineMeta {
  /** Stable key used in payloads (the child table name unless configured). */
  name: string
  label: string
  /** Admin slug of the child model when registered (for "open" links). */
  model: string | null
  primaryKey: string
  fkField: string
  /** Editable child fields, in display order (the FK and primary key are omitted). */
  fields: AdminFieldMeta[]
  /** Blank rows offered for new children (Django: `extra`). */
  extra: number
  displayField: string
}

export interface AdminManyToManyMeta {
  name: string
  label: string
  /** Admin slug of the target model (options come from its `_choices`). */
  target: string
  help?: string | undefined
}

export interface AdminPermissions {
  create: boolean
  update: boolean
  delete: boolean
}

/** The current user's effective permissions on a model (Django: has_view/add/change/delete_permission). */
export type { AdminModelAccess } from './auth'

export interface AdminModelMeta {
  slug: string
  /** Iconify icon name, e.g. `i-lucide-file-text`. */
  icon: string
  label: string
  labelPlural: string
  group: string
  primaryKey: string
  displayField: string
  perPage: number
  ordering: string[]
  listDisplay: string[]
  searchFields: string[]
  permissions: AdminPermissions
  /** Effective view/add/change/delete for the signed-in user (`permissions` is derived from it). */
  access: import('./auth').AdminModelAccess
  /** Every non-excluded field, in `fields` order (then table order). */
  fields: AdminFieldMeta[]
  /** Change-form sections; one untitled section with every field when `fieldsets` isn't configured. */
  fieldsets: AdminFieldsetMeta[]
  listFilter: AdminFilterMeta[]
  /** Date field used for the year → month → day drill-down. */
  dateHierarchy: string | null
  listEditable: string[]
  actions: AdminActionMeta[]
  objectActions: AdminObjectActionMeta[]
  inlines: AdminInlineMeta[]
  manyToMany: AdminManyToManyMeta[]
  viewOnSite: boolean
}

export type AdminDateLevel = 'year' | 'month' | 'day'

export interface AdminDateHierarchy {
  field: string
  /** Granularity of `buckets`; the drill-down stops at `day`. */
  level: AdminDateLevel
  /** Currently selected parts, e.g. `{ year: 2026, month: 11 }`. */
  selected: { year?: number, month?: number, day?: number }
  buckets: { value: number, count: number }[]
}

export type AdminRow = Record<string, unknown>

export interface AdminListResponse {
  items: AdminRow[]
  total: number
  page: number
  perPage: number
  /** Display labels for relation columns: `{ [fieldKey]: { [id]: label } }`. */
  labels: Record<string, Record<string, string>>
  dateHierarchy: AdminDateHierarchy | null
  /** `viewOnSite` URLs by primary key, when configured. */
  siteUrls: Record<string, string>
}

export interface AdminChoice {
  value: string | number
  label: string
}

export interface AdminIndexModel {
  slug: string
  icon: string
  label: string
  labelPlural: string
  count: number
  /** The table doesn't exist yet (no migration for a newly registered model); `count` is 0. */
  unmigrated?: boolean
  permissions: AdminPermissions
  /** Effective view/add/change/delete for the signed-in user (`permissions` is derived from it). */
  access: import('./auth').AdminModelAccess
}

export interface AdminIndexResponse {
  groups: { name: string, models: AdminIndexModel[] }[]
}

export interface AdminValidationIssue {
  path: string
  message: string
}

export interface AdminBulkDeleteResponse {
  deleted: number
}

export interface AdminActionResponse {
  message: string
  /** Navigate here afterwards (object actions only). */
  redirect?: string
}

export type AdminActionFlag = 'add' | 'change' | 'delete' | 'action'

/** JSON stored in `admin_log_entry.change_message`. */
export interface AdminChangeMessage {
  /** Changed field keys (`change`) or initial fields (`add`). */
  fields?: string[]
  /** Admin action name (`action`). */
  action?: string
  /** Inline child changes: `{ [inlineLabel]: { added, changed, deleted } }`. */
  inlines?: Record<string, { added: number, changed: number, deleted: number }>
  /** Many-to-many sets that were replaced. */
  manyToMany?: string[]
  /** Free-form note, e.g. an action's result message. */
  note?: string
}

export interface AdminLogEntry {
  id: number
  actionTime: string
  userId: string | null
  userLabel: string | null
  model: string
  modelLabel: string
  objectId: string
  objectRepr: string
  actionFlag: AdminActionFlag
  changeMessage: AdminChangeMessage | null
}

export interface AdminLogResponse {
  entries: AdminLogEntry[]
}

export interface AdminInlineRow {
  /** Primary key of an existing child row; absent for new rows. */
  pk?: string | number | undefined
  values: Record<string, unknown>
}

/** Change-form data beyond the row itself. */
export interface AdminFormContext {
  siteUrl: string | null
  /** Object actions currently available for this row (their `visible` check passed). */
  objectActions: string[]
  /** Existing child rows per inline. */
  inlines: Record<string, AdminRow[]>
  /** Selected target ids per many-to-many. */
  manyToMany: Record<string, (string | number)[]>
}

/** Client-side state of one inline row on the change form. */
export interface AdminInlineFormRow {
  /** Stable key for rendering. */
  key: string
  pk?: string | number
  /** Form-widget values (see `adminToFormValue`). */
  values: Record<string, unknown>
  /** Existing row marked for deletion on save. */
  deleted: boolean
}

export interface AdminRelatedPayload {
  inlines?: Record<string, { rows: AdminInlineRow[], deleted: (string | number)[] }> | undefined
  manyToMany?: Record<string, (string | number)[]> | undefined
}
