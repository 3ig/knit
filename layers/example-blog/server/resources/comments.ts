/**
 * Public comments API (DRF: `ModelViewSet` + `IsAuthenticatedOrReadOnly` + an "is owner"
 * object permission + `perform_create`), served at `/api/r/comments`.
 *
 * - Anyone lists approved comments: `GET /api/r/comments?postId=3`.
 * - Signed-in users comment; the author comes from the session and `approved` is read-only.
 * - Authors see their own comments while they await moderation, and may edit or delete them.
 * - Moderators (`blog.change_comment`) see everything.
 */
import { and, eq, inArray, or } from 'drizzle-orm'
import { user } from '@knit-framework/core/schema'
import { ValidationError } from '@knit-framework/core/models'
import { defineResource, isOwner } from '@knit-framework/core/resources'
import { comment, post } from '../database/schema'

const MODERATE = 'blog.change_comment'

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
    update: [isOwner('authorId'), MODERATE],
    delete: [isOwner('authorId'), 'blog.delete_comment'],
  },

  // Row-level scoping: visitors see approved comments, authors also their own pending ones.
  scope(ctx) {
    if (ctx.can(MODERATE)) return undefined
    return ctx.user ? or(eq(comment.approved, true), eq(comment.authorId, ctx.user.id)) : { approved: true }
  },

  async beforeCreate(data, ctx) {
    if (!ctx.user) throw new ValidationError('Sign in to comment.')
    const postId = Number(data.postId)
    if (Number.isInteger(postId)) {
      const [target] = await ctx.db.select({ id: post.id }).from(post)
        .where(and(eq(post.id, postId), eq(post.published, true)))
      if (!target) throw new ValidationError({ postId: 'Comments are only open on published posts.' })
    }
    return { ...data, authorId: ctx.user.id }
  },

  // A comment stays on its post.
  beforeUpdate({ postId: _postId, ...data }) {
    return data
  },

  // One query for every author on the page (Django: `prefetch_related('author')`).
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
