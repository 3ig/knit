import { getTableName } from 'drizzle-orm'
import type { PgTable } from 'drizzle-orm/pg-core'
import type { FieldKey } from '../models'
import type { ResourceDefinition, ResourceOptions, SerializedRow } from './types'
import { knitError } from '../../../shared/errors'

const SLUG_RE = /^[a-z0-9][\w-]*$/i
/** Path segments the endpoints use themselves; a slug can't be one of them. */
const RESERVED_SLUGS = new Set(['openapi.json', 'docs', '_schema', '_choices'])

/**
 * Exposes a table as a public REST resource.
 * Export the result from a layer's `server/resources/<name>.ts`; it is discovered at build time
 * and served under `/api/r/<slug>` (list, create, retrieve, update, delete, `_schema`,
 * `_choices` and OpenAPI). Every write goes through `useModel(table)`, so validators, `clean()`
 * and signals run.
 *
 * The literal `slug`, the `filterFields` and the return type of `serialize` end up in
 * `Knit.Resources`, which types `useResource('comments')` on the client.
 *
 * Throws `KNIT_E1502` for an invalid or reserved slug.
 *
 * @param table The Drizzle table to expose.
 * @param options Fields, permissions, scope, hooks and serializer; see `ResourceOptions`.
 * @signature function defineResource(table: PgTable, options?: ResourceOptions): ResourceDefinition
 * @example
 * ```ts
 * import { defineResource, isOwner } from '@knit-framework/core/resources'
 * import { comment } from '../database/schema'
 *
 * export default defineResource(comment, {
 *   slug: 'comments',
 *   fields: ['id', 'postId', 'authorId', 'body', 'approved', 'createdAt'],
 *   readonlyFields: ['authorId', 'approved', 'createdAt'],
 *   filterFields: ['postId'],
 *   permissions: { list: 'public', create: 'authenticated', update: [isOwner('authorId'), 'blog.change_comment'] },
 *   scope: ctx => (ctx.can('blog.change_comment') ? undefined : { approved: true }),
 *   beforeCreate: (data, ctx) => ({ ...data, authorId: ctx.user!.id }),
 * })
 * ```
 */
export function defineResource<
  T extends PgTable,
  P = undefined,
  // Without a `slug` the table name is the slug, at runtime and in the type.
  const Slug extends string = T['_']['name'],
  const Filter extends FieldKey<T> = never,
  Serialized extends SerializedRow = never,
>(
  table: T,
  options: ResourceOptions<T, P, Slug, Filter, Serialized> = {},
): ResourceDefinition<T, Slug, Filter, Serialized> {
  const slug = (options.slug ?? getTableName(table)) as Slug
  if (!SLUG_RE.test(slug) || RESERVED_SLUGS.has(slug)) {
    throw knitError('KNIT_E1502', `[knit:resources] Invalid resource slug "${slug}" (letters, digits, "-" and "_"; not ${[...RESERVED_SLUGS].join(', ')}).`)
  }
  return { kind: 'knit-resource', table, slug, options: options as unknown as ResourceOptions<T, unknown> }
}

/** @internal True if `value` is a resource returned by `defineResource()`. */
export function isResource(value: unknown): value is ResourceDefinition {
  return !!value && typeof value === 'object' && (value as { kind?: unknown }).kind === 'knit-resource'
}
