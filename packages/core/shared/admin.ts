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
  | 'json'

export interface AdminRelationMeta {
  /** Admin slug of the referenced model, or `null` if it isn't registered. */
  model: string | null
  /** SQL name of the referenced table. */
  table: string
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
  maxLength?: number
  enumValues?: string[]
  relation?: AdminRelationMeta
  /** Help text shown under the form field (config `help`). */
  help?: string
  /** Auto-fill this field from another field while creating (config `prepopulatedFields`). */
  prepopulateFrom?: string
}

export interface AdminPermissions {
  create: boolean
  update: boolean
  delete: boolean
}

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
  /** Every non-excluded field, in table order. */
  fields: AdminFieldMeta[]
}

export type AdminRow = Record<string, unknown>

export interface AdminListResponse {
  items: AdminRow[]
  total: number
  page: number
  perPage: number
  /** Display labels for relation columns: `{ [fieldKey]: { [id]: label } }`. */
  labels: Record<string, Record<string, string>>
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
  permissions: AdminPermissions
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
