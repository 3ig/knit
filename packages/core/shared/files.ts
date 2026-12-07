/**
 * File storage contract shared by the server (`fileColumn`, `/api/_knit/files`) and the UI
 * (`<KnitFileInput>`). Import via `#knit/files-types` (or `@knit-framework/core/files-types`).
 */

/** What a `fileColumn()` stores (jsonb): enough to serve and describe the file. */
export interface StoredFile {
  /** Storage key, e.g. `2026/11/3f2a…/report.pdf`. */
  key: string
  /** Original file name. */
  name: string
  /** Size in bytes. */
  size: number
  /** MIME type. */
  type: string
}

/** Admin widget type for file columns (inferred automatically for `fileColumn()`). */
export const FILE_WIDGET = 'file' as const
/** The admin widget type for file columns: `'file'`. */
export type FileWidget = typeof FILE_WIDGET

/** Base URL that uploads are posted to and served from. */
export const FILES_ENDPOINT = '/api/_knit/files'

/** Where the upload limits are published (`GET`, public): `UploadLimits`. */
export const FILES_LIMITS_ENDPOINT = `${FILES_ENDPOINT}/_limits`

/** The upload limits of this server, as `GET FILES_LIMITS_ENDPOINT` returns them. */
export interface UploadLimits {
  /** Largest upload, in bytes (`NUXT_KNIT_STORAGE_MAX_SIZE`). */
  maxSize: number
  /** Accepted MIME types; `type/*` wildcards; empty: everything (`NUXT_KNIT_STORAGE_ALLOWED_TYPES`). */
  allowedTypes: string[]
}

/**
 * True when `type` is in `allowed`. `type/*` wildcards are supported; an empty list allows everything.
 * @example isAllowedType('image/png', ['image/*', 'application/pdf']) // true
 */
export function isAllowedType(type: string, allowed: readonly string[]): boolean {
  if (!allowed.length) return true
  const t = type.toLowerCase()
  return allowed.some((a) => {
    const rule = a.toLowerCase()
    return rule.endsWith('/*') ? t.startsWith(rule.slice(0, -1)) : t === rule
  })
}

/** The JSON body a `POST` to `FILES_ENDPOINT` returns. */
export interface UploadResponse {
  /** The stored files, in upload order. */
  files: StoredFile[]
}

/** Public URL for a stored file (or key). */
export function fileUrl(file: StoredFile | string): string {
  const key = typeof file === 'string' ? file : file.key
  return `${FILES_ENDPOINT}/${key.split('/').map(encodeURIComponent).join('/')}`
}

/** True when `value` has the shape of a `StoredFile`. */
export function isStoredFile(value: unknown): value is StoredFile {
  if (!value || typeof value !== 'object') return false
  const v = value as Record<string, unknown>
  return typeof v['key'] === 'string' && typeof v['name'] === 'string' && typeof v['size'] === 'number' && typeof v['type'] === 'string'
}

/**
 * Marks a column built by `fileColumn()` so the admin can infer the file widget.
 * Stored on the column's config object (which drizzle shares between builder and column);
 * `Symbol.for` keeps it working across duplicated module instances.
 */
export const FILE_COLUMN_MARK: unique symbol = Symbol.for('knit.fileColumn') as never

/** True when `column` was built by `fileColumn()`. */
export function isFileColumn(column: unknown): boolean {
  const config = (column as { config?: Record<symbol, unknown> } | null)?.config
  return Boolean(config && config[FILE_COLUMN_MARK])
}
