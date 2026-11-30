/**
 * File storage contract shared by the server (`fileColumn`, `/api/_framework/files`) and the UI
 * (`<KnitFileInput>`). Import via `#framework/files-types` (or `@framework/core/files-types`).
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

/** Admin widget type for file columns; reserved for the admin form integration. */
export const FILE_WIDGET = 'file' as const
export type FileWidget = typeof FILE_WIDGET

/** Base URL that uploads are posted to and served from. */
export const FILES_ENDPOINT = '/api/_framework/files'

export interface UploadResponse {
  files: StoredFile[]
}

/** Public URL for a stored file (or key). */
export function fileUrl(file: StoredFile | string): string {
  const key = typeof file === 'string' ? file : file.key
  return `${FILES_ENDPOINT}/${key.split('/').map(encodeURIComponent).join('/')}`
}

export function isStoredFile(value: unknown): value is StoredFile {
  if (!value || typeof value !== 'object') return false
  const v = value as Record<string, unknown>
  return typeof v.key === 'string' && typeof v.name === 'string' && typeof v.size === 'number' && typeof v.type === 'string'
}
