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

/** The table a foreign-key field points at. */
export interface AdminRelationMeta {
  /** Admin slug of the referenced model, or `null` if it isn't registered. */
  model: string | null
  /** SQL name of the referenced table. */
  table: string
  /** The foreign-key column holds numbers (vs. strings). */
  numeric: boolean
}

/** One field of an admin model, as the UI renders it. */
export interface AdminFieldMeta {
  /** JS property name on the row. */
  key: string
  /** SQL column name. */
  column: string
  /** Form label, humanized from the key (`categoryId` → `Category`). */
  label: string
  /** Form widget: the config's `widgets` entry, else inferred from the column. */
  widget: AdminWidget
  /** Must be supplied on create. */
  required: boolean
  /** The column accepts `null`. */
  nullable: boolean
  /** Shown but not editable: listed in `readonlyFields`, generated, or a primary key with a default. */
  readonly: boolean
  /** The primary key column. */
  primary: boolean
  /** Maximum length of a `varchar` column. */
  maxLength?: number | undefined
  /** Allowed values of an enum column. */
  enumValues?: string[] | undefined
  /** Set for foreign-key fields. */
  relation?: AdminRelationMeta | undefined
  /** Help text shown under the form field (config `help`). */
  help?: string | undefined
  /** Auto-fill this field from another field while creating (config `prepopulatedFields`). */
  prepopulateFrom?: string | undefined
}

/**
 * How a list filter offers its options: yes/no (`boolean`), fixed enum values (`choices`), rows
 * of the related model (`relation`), distinct column values (`values`) or date presets (`date`).
 */
export type AdminFilterType = 'boolean' | 'choices' | 'relation' | 'values' | 'date'

/** A `listFilter` entry, resolved for the UI. */
export interface AdminFilterMeta {
  /** Field key being filtered. */
  field: string
  /** Filter label. */
  label: string
  /** Kind of filter. */
  type: AdminFilterType
  /** Static options (`boolean` and `choices`). Relation options come from the target's `_choices`. */
  options?: AdminChoice[]
  /** Target model slug for `relation` filters. */
  relationModel?: string
  /** Offer an "is empty" option. */
  nullable: boolean
}

/** A bulk action, as the UI shows it. */
export interface AdminActionMeta {
  /** Action identifier, used in its endpoint URL. */
  name: string
  /** Menu or button label. */
  label: string
  /** Iconify icon name. */
  icon?: string | undefined
  /** Button color. */
  color: AdminColor
  /** Confirmation text; `undefined` runs the action immediately. */
  confirm?: string | undefined
}

/** The control used for an object action input. */
export type AdminActionInputType = 'text' | 'password' | 'textarea' | 'number' | 'boolean' | 'datetime'

/** An input collected (in a modal) before running an object action. */
export interface AdminActionInput {
  /** Key of the value in the handler's `input`. */
  key: string
  /** Field label. */
  label: string
  /** Control type. */
  type: AdminActionInputType
  /** The modal can't be submitted while the input is empty. */
  required?: boolean
  /** Help text under the input. */
  help?: string
  /** Placeholder text. */
  placeholder?: string
  /** Minimum length for text/password inputs. */
  minLength?: number
}

/** An object action (a change-form button), as the UI shows it. */
export interface AdminObjectActionMeta extends AdminActionMeta {
  /** Inputs asked for in a modal before running; empty when none. */
  inputs: AdminActionInput[]
}

/** A change-form section, as the UI renders it. */
export interface AdminFieldsetMeta {
  /** Section heading (empty for the default single section). */
  title: string
  /** Text shown under the heading. */
  description?: string | undefined
  /** Field keys in this section, in order. */
  fields: string[]
  /** The section can be collapsed. */
  collapsible: boolean
  /** Starts collapsed (only with `collapsible`). */
  collapsed: boolean
}

/** An inline (child rows edited on the parent's change form), as the UI renders it. */
export interface AdminInlineMeta {
  /** Stable key used in payloads (the child table name unless configured). */
  name: string
  /** Section title. */
  label: string
  /** Admin slug of the child model when registered (for "open" links). */
  model: string | null
  /** JS key of the child table's primary key. */
  primaryKey: string
  /** Child field pointing at the parent. */
  fkField: string
  /** Editable child fields, in display order (the FK and primary key are omitted). */
  fields: AdminFieldMeta[]
  /** Blank rows offered for new children. */
  extra: number
  /** Child field used to label a row. */
  displayField: string
}

/** A many-to-many field, as the UI renders it. */
export interface AdminManyToManyMeta {
  /** Stable key used in payloads (the join table name unless configured). */
  name: string
  /** Field label. */
  label: string
  /** Admin slug of the target model (options come from its `_choices`). */
  target: string
  /** Help text under the field. */
  help?: string | undefined
}

/** Which writes a model allows (the config's `permissions`, narrowed to the user in API responses). */
export interface AdminPermissions {
  /** Rows can be created. */
  create: boolean
  /** Rows can be edited. */
  update: boolean
  /** Rows can be deleted. */
  delete: boolean
}

/** The current user's effective permissions on a model. */
export type { AdminModelAccess } from './auth'

/** Everything the admin UI needs to render one model (`GET /api/_admin/:model/_meta`). */
export interface AdminModelMeta {
  /** URL segment (`/admin/<slug>`). */
  slug: string
  /** Iconify icon name, e.g. `i-lucide-file-text`. */
  icon: string
  /** Singular label. */
  label: string
  /** Plural label. */
  labelPlural: string
  /** Sidebar group. */
  group: string
  /** JS key of the primary key. */
  primaryKey: string
  /** Field used to label a row. */
  displayField: string
  /** List page size. */
  perPage: number
  /** Default list order (`-field` is descending). Default: newest primary key first. */
  ordering: string[]
  /** Columns shown in the list. */
  listDisplay: string[]
  /** Fields the search box matches. */
  searchFields: string[]
  /** Which writes the signed-in user may make. */
  permissions: AdminPermissions
  /** Effective view/add/change/delete for the signed-in user (`permissions` is derived from it). */
  access: import('./auth').AdminModelAccess
  /** Every non-excluded field, in `fields` order (then table order). */
  fields: AdminFieldMeta[]
  /** Change-form sections; one untitled section with every field when `fieldsets` isn't configured. */
  fieldsets: AdminFieldsetMeta[]
  /** List filters. */
  listFilter: AdminFilterMeta[]
  /** Date field used for the year → month → day drill-down. */
  dateHierarchy: string | null
  /** The owner field of the model's row-level policy (`assignOwner`), for the list's "Mine" toggle; `null` without one. */
  ownerField: string | null
  /** Fields edited in place in the list. */
  listEditable: string[]
  /** Bulk actions. */
  actions: AdminActionMeta[]
  /** Change-form buttons. */
  objectActions: AdminObjectActionMeta[]
  /** Inlines on the change form. */
  inlines: AdminInlineMeta[]
  /** Many-to-many fields on the change form. */
  manyToMany: AdminManyToManyMeta[]
  /** The model has a `viewOnSite` function. */
  viewOnSite: boolean
}

/** A level of the date drill-down. */
export type AdminDateLevel = 'year' | 'month' | 'day'

/** The date drill-down bar's state, returned with a list. */
export interface AdminDateHierarchy {
  /** The `dateHierarchy` field. */
  field: string
  /** Granularity of `buckets`; the drill-down stops at `day`. */
  level: AdminDateLevel
  /** Currently selected parts, e.g. `{ year: 2026, month: 11 }`. */
  selected: { year?: number, month?: number, day?: number }
  /** The years, months or days that have rows, with their row counts. */
  buckets: { value: number, count: number }[]
}

/** A row as the admin API sends it: field key to JSON value. */
export type AdminRow = Record<string, unknown>

/** One page of a model's list (`GET /api/_admin/:model`). */
export interface AdminListResponse {
  /** Rows on this page. */
  items: AdminRow[]
  /** Rows matching the search and filters, across every page. */
  total: number
  /** This page's number (1-based). */
  page: number
  /** Page size used. */
  perPage: number
  /** Display labels for relation columns: `{ [fieldKey]: { [id]: label } }`. */
  labels: Record<string, Record<string, string>>
  /** The date drill-down, or `null` when the model has no `dateHierarchy`. */
  dateHierarchy: AdminDateHierarchy | null
  /**
   * Per-row permissions, `{ [primaryKey]: { change, delete } }`, when the model has a row-level
   * policy that applies to this user; absent otherwise (the model-level permissions decide).
   */
  access?: Record<string, AdminRowAccess>
  /** `viewOnSite` URLs by primary key, when configured. */
  siteUrls: Record<string, string>
}

/** One option of a select (`GET /api/_admin/:model/_choices`, filter options). */
export interface AdminChoice {
  /** The stored value (a primary key for relations). */
  value: string | number
  /** Text shown for it. */
  label: string
}

/** One model on the admin dashboard. */
export interface AdminIndexModel {
  /** URL segment (`/admin/<slug>`). */
  slug: string
  /** Iconify icon name. */
  icon: string
  /** Singular label. */
  label: string
  /** Plural label. */
  labelPlural: string
  /** Number of rows. */
  count: number
  /** The table doesn't exist yet (no migration for a newly registered model); `count` is 0. */
  unmigrated?: boolean
  /** Which writes the signed-in user may make. */
  permissions: AdminPermissions
  /** Effective view/add/change/delete for the signed-in user (`permissions` is derived from it). */
  access: import('./auth').AdminModelAccess
}

/** The admin dashboard (`GET /api/_admin`): the models the user may view, by sidebar group. */
export interface AdminIndexResponse {
  /** Sidebar groups with their models. */
  groups: { name: string, models: AdminIndexModel[] }[]
}

/** One field-level problem in a 422 response's `data.issues`. */
export interface AdminValidationIssue {
  /** Field key (`''` for a row-level error). */
  path: string
  /** Human-readable message. */
  message: string
}

/** Response of a bulk delete. */
export interface AdminBulkDeleteResponse {
  /** Number of rows deleted. */
  deleted: number
}

/** Response of a bulk or object action. */
export interface AdminActionResponse {
  /** Message shown as a toast (English, or the action's own text). */
  message: string
  /** Values for the translated message, when the action's handler returned some (bulk actions always send `count`). */
  params?: Record<string, string | number>
  /** Which translation to use under the action's key: `done` unless the handler chose another. */
  key?: string
  /** Navigate here afterwards (object actions only). */
  redirect?: string
}

/** What a history entry records: a create, a change, a delete or an action run. */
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

/** One admin history entry, as the history endpoints return it. */
export interface AdminLogEntry {
  /** Entry id. */
  id: number
  /** When it happened (ISO 8601). */
  actionTime: string
  /** The acting user, or `null` if unknown or deleted. */
  userId: string | null
  /** The acting user's name or email. */
  userLabel: string | null
  /** Admin slug of the model. */
  model: string
  /** The model's label (the slug when it is no longer registered). */
  modelLabel: string
  /** Primary key of the object. */
  objectId: string
  /** How the object was shown when the entry was written. */
  objectRepr: string
  /** What happened. */
  actionFlag: AdminActionFlag
  /** Details: changed fields, action name, inline counts. */
  changeMessage: AdminChangeMessage | null
}

/** Response of the history endpoint (`GET /api/_admin/_log`). */
export interface AdminLogResponse {
  /** Entries, newest first. */
  entries: AdminLogEntry[]
}

/** One inline child row in a save payload. */
export interface AdminInlineRow {
  /** Primary key of an existing child row; absent for new rows. */
  pk?: string | number | undefined
  /** The child's field values. */
  values: Record<string, unknown>
}

/** What the current user may do with one row, under the model's row-level policy. */
export interface AdminRowAccess {
  /** May change it. */
  change: boolean
  /** May delete it. */
  delete: boolean
}

/** Change-form data beyond the row itself. */
export interface AdminFormContext {
  /** The row's `viewOnSite` URL, or `null`. */
  siteUrl: string | null
  /** Object actions currently available for this row (their `visible` check passed). */
  objectActions: string[]
  /** Existing child rows per inline. */
  inlines: Record<string, AdminRow[]>
  /** Selected target ids per many-to-many. */
  manyToMany: Record<string, (string | number)[]>
  /** What the user may do with this row under the model's row-level policy; absent without one. */
  access?: AdminRowAccess
}

/** Client-side state of one inline row on the change form. */
export interface AdminInlineFormRow {
  /** Stable key for rendering. */
  key: string
  /** Primary key of an existing child row; absent for new rows. */
  pk?: string | number
  /** Form-widget values (see `adminToFormValue`). */
  values: Record<string, unknown>
  /** Existing row marked for deletion on save. */
  deleted: boolean
}

/** Inline and many-to-many changes sent with a create or update from the change form. */
export interface AdminRelatedPayload {
  /** Per inline name: rows to create or update, and primary keys of rows to delete. */
  inlines?: Record<string, { rows: AdminInlineRow[], deleted: (string | number)[] }> | undefined
  /** Per many-to-many name: the full set of selected target ids (replaces the current set). */
  manyToMany?: Record<string, (string | number)[]> | undefined
}
