import { getTableName } from 'drizzle-orm'
import type { PgTable } from 'drizzle-orm/pg-core'
import type { ResourceDefinition, ResourceOptions } from './types'

const SLUG_RE = /^[a-z0-9][\w-]*$/i
/** Path segments the endpoints use themselves; a slug can't be one of them. */
const RESERVED_SLUGS = new Set(['openapi.json', 'docs', '_schema', '_choices'])

/**
 * Exposes a table as a public REST resource (Django REST Framework: `ModelViewSet`).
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
 */
export function defineResource<T extends PgTable, P = undefined>(
  table: T,
  options: ResourceOptions<T, P> = {},
): ResourceDefinition<T> {
  const slug = options.slug ?? getTableName(table)
  if (!SLUG_RE.test(slug) || RESERVED_SLUGS.has(slug)) {
    throw new Error(`[knit:resources] Invalid resource slug "${slug}" (letters, digits, "-" and "_"; not ${[...RESERVED_SLUGS].join(', ')}).`)
  }
  return { kind: 'knit-resource', table, slug, options: options as ResourceOptions<T, unknown> }
}

export function isResource(value: unknown): value is ResourceDefinition {
  return !!value && typeof value === 'object' && (value as { kind?: unknown }).kind === 'knit-resource'
}
