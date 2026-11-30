/**
 * Model field helpers (Django: `FileField`). Kept free of storage drivers so schema files,
 * drizzle-kit and the CLI can import them cheaply.
 */
import { jsonb } from 'drizzle-orm/pg-core'
import { FILE_COLUMN_MARK, type StoredFile } from '../../../shared/files'

/** Drizzle column holding a stored file's metadata (jsonb): `avatar: fileColumn('avatar')`. */
export function fileColumn(name: string) {
  const builder = jsonb(name).$type<StoredFile>()
  // Let the admin infer its file widget (see `isFileColumn`).
  ;(builder as unknown as { config: Record<symbol, unknown> }).config[FILE_COLUMN_MARK] = true
  return builder
}
