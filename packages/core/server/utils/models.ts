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

/**
 * The model service for `table`, bound to `useDB()` unless `{ db }` is given. Every write is
 * validated (drizzle-zod, field validators, `clean()`), fires signals and runs in a transaction.
 * @param table The Drizzle table.
 * @param options `db`: a database or transaction to use instead of `useDB()`.
 * @example
 * ```ts
 * const products = useModel(tables.product)
 *
 * await products.create({ name: 'Mug', slug: 'mug', price: '9.50' })  // throws ValidationError
 * const mug = await products.get({ slug: 'mug' })                      // throws DoesNotExistError (404)
 * await products.update(mug.id, { inStock: false })
 * const page = await products.paginate({ where: { inStock: true } }, { page: 2, perPage: 20 })
 * ```
 */
export function useModel<T extends PgTable>(table: T, options: UseModelOptions = {}): ModelService<T> {
  return createModelService(table, { db: options.db ?? useDB() })
}
