/**
 * Nitro auto-imports for the model layer. `useModel(table)` defaults to `useDB()`.
 */
import type { PgTable } from 'drizzle-orm/pg-core'
import { useModel as createModelService, type ModelService, type UseModelOptions } from '../lib/models'

export {
  defineModelMeta,
  DoesNotExistError,
  getModelMeta,
  MultipleObjectsReturnedError,
  signals,
  ValidationError,
} from '../lib/models'

/** The model service for `table` (Django: `Model.objects`), bound to `useDB()` unless `{ db }` is given. */
export function useModel<T extends PgTable>(table: T, options: UseModelOptions = {}): ModelService<T> {
  return createModelService(table, { db: options.db ?? useDB() })
}
