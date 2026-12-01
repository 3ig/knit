/**
 * Model field helpers. Kept free of storage drivers so schema files,
 * drizzle-kit and the CLI can import them cheaply.
 */
import { jsonb } from 'drizzle-orm/pg-core'
import { FILE_COLUMN_MARK, type StoredFile } from '../../../shared/files'

/**
 * Drizzle column holding a stored file's metadata (jsonb): `avatar: fileColumn('avatar')`.
 * The admin shows an upload widget for it.
 * @param name The database column name.
 * @example
 * import { fileColumn } from '@knit-framework/core/fields'
 *
 * export const doc = pgTable('docs_doc', {
 *   id: serial('id').primaryKey(),
 *   attachment: fileColumn('attachment'),
 * })
 */
export function fileColumn(name: string) {
  const builder = jsonb(name).$type<StoredFile>()
  // Let the admin infer its file widget (see `isFileColumn`).
  ;(builder as unknown as { config: Record<symbol, unknown> }).config[FILE_COLUMN_MARK] = true
  return builder
}
