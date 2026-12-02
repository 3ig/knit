/**
 * Nitro auto-imports for the model layer. `useModel(table)` defaults to `useDB()`.
 */
import type { H3Event } from 'h3'
import type { PgTable } from 'drizzle-orm/pg-core'
import { NO_ACCESS } from '../../shared/auth'
import { ambientTransaction, useModel as createModelService, type ModelActor, type ModelService, type UseModelOptions } from '../lib/models'

export {
  defineModelMeta,
  DoesNotExistError,
  getModelMeta,
  MultipleObjectsReturnedError,
  notDeletedWhere,
  PermissionDeniedError,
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
  // Inside a model write (clean(), validators, signal receivers), join its transaction.
  return createModelService(table, { db: options.db ?? ambientTransaction() ?? useDB(), ...(options.actor ? { actor: options.actor } : {}) })
}

/**
 * The request's user as a model actor (anonymous: `user: null`), for `useModel(table).as(actor)`:
 * the model's row-level policy then applies to every read and write. `organization` is the
 * session's active organization with the user's role there (or `null`).
 * @example
 * ```ts
 * export default defineEventHandler(async (event) => {
 *   const posts = useModel(tables.post).as(await requestActor(event))
 *   return posts.find()   // only the posts the policy lets this user see
 * })
 * ```
 */
export async function requestActor(event: H3Event): Promise<ModelActor> {
  const session = await getAuthSession(event)
  return session && !session.user.banned
    ? { user: session.user as ModelActor['user'], access: session.access, organization: await requestOrganization(event) }
    : { user: null, access: NO_ACCESS, organization: null }
}
