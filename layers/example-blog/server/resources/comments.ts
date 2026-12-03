/**
 * Public comments API, served at `/api/r/comments`.
 *
 * - Anyone lists approved comments: `GET /api/r/comments?postId=3`.
 * - Signed-in users comment; the author comes from the session and `approved` is read-only.
 *
 * Who sees and changes which comment (authors their own pending ones, moderators everything) is
 * the comment model's row-level policy, in `server/database/schema.ts`: this resource applies it.
 */
import { and, eq, inArray } from 'drizzle-orm'
import { user } from '@knit-framework/core/schema'
import { notDeletedWhere, ValidationError } from '@knit-framework/core/models'
import { defineResource } from '@knit-framework/core/resources'
import { comment, post } from '../database/schema'

export default defineResource(comment, {
  slug: 'comments',
  fields: ['id', 'postId', 'authorId', 'body', 'approved', 'createdAt', 'updatedAt'],
  readonlyFields: ['authorId', 'approved', 'createdAt', 'updatedAt'],
  labels: { body: 'Comment' },
  filterFields: ['postId', 'approved'],
  searchFields: ['body'],
  ordering: ['createdAt'],
  perPage: 50,

  permissions: {
    list: 'public',
    retrieve: 'public',
    create: 'authenticated',
    // Which comments: the model's policy (their own, or any for moderators).
    update: 'authenticated',
    delete: 'authenticated',
  },

  async beforeCreate(data, ctx) {
    if (!ctx.user) throw new ValidationError('Sign in to comment.')
    const postId = Number(data.postId)
    if (Number.isInteger(postId)) {
      const [target] = await ctx.db.select({ id: post.id }).from(post)
        .where(and(eq(post.id, postId), eq(post.published, true), notDeletedWhere(post)))
      if (!target) throw new ValidationError({ postId: 'Comments are only open on published posts.' })
    }
    return { ...data, authorId: ctx.user.id }
  },

  // A comment stays on its post.
  beforeUpdate({ postId: _postId, ...data }) {
    return data
  },

  // One query for every author on the page.
  async prefetch(rows, ctx) {
    const ids = [...new Set(rows.map(r => r.authorId))]
    if (!ids.length) return new Map<string, string>()
    const authors = await ctx.db.select({ id: user.id, name: user.name }).from(user).where(inArray(user.id, ids))
    return new Map(authors.map(a => [a.id, a.name]))
  },

  serialize(row, _ctx, authors) {
    return {
      id: row.id,
      postId: row.postId,
      authorId: row.authorId,
      author: { id: row.authorId, name: authors.get(row.authorId) ?? 'Former member' },
      body: row.body,
      approved: row.approved,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    }
  },
})
