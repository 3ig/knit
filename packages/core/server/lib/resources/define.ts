import { getTableName } from 'drizzle-orm'
import type { PgTable } from 'drizzle-orm/pg-core'
import type { FieldKey } from '../models'
import type { ResourceDefinition, ResourceOptions, SerializedRow } from './types'

const SLUG_RE = /^[a-z0-9][\w-]*$/i
/** Path segments the endpoints use themselves; a slug can't be one of them. */
const RESERVED_SLUGS = new Set(['openapi.json', 'docs', '_schema', '_choices'])

/**
 * Exposes a table as a public REST resource.
 * Export the result from a layer's `server/resources/<name>.ts`; it is discovered at build time
 * and served under `/api/r/<slug>`:
 *
 * ```ts
 * import { defineResource, isOwner } from '@knit-framework/core/resources'
 * export default defineResource(comment, {
 *   slug: 'comments',
 *   fields: ['id', 'postId', 'authorId', 'body', 'approved', 'createdAt'],
 *   readonlyFields: ['authorId', 'approved', 'createdAt'],
 *   permissions: { list: 'public', create: 'authenticated', update: isOwner('authorId') },
 *   beforeCreate: (data, ctx) => ({ ...data, authorId: ctx.user!.id }),
 * })
 * ```
 *
 * The literal `slug`, the `filterFields` and the return type of `serialize` end up in
 * `Knit.Resources`, which types `useResource('comments')` on the client.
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
    throw new Error(`[knit:resources] Invalid resource slug "${slug}" (letters, digits, "-" and "_"; not ${[...RESERVED_SLUGS].join(', ')}).`)
  }
  return { kind: 'knit-resource', table, slug, options: options as unknown as ResourceOptions<T, unknown> }
}

export function isResource(value: unknown): value is ResourceDefinition {
  return !!value && typeof value === 'object' && (value as { kind?: unknown }).kind === 'knit-resource'
}
