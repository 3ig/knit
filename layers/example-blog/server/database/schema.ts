import { eq, or, relations, sql } from 'drizzle-orm'
import { boolean, index, integer, pgTable, serial, text, timestamp, uniqueIndex, varchar } from 'drizzle-orm/pg-core'
import { fileColumn } from '@knit-framework/core/fields'
import { defineModelMeta, isRowOwner, signals, ValidationError } from '@knit-framework/core/models'
import { broadcastModel } from '@knit-framework/core/realtime'
import { searchIndex, searchVector, softDeleteColumn, user } from '@knit-framework/core/schema'

export const category = pgTable('blog_category', {
  id: serial('id').primaryKey(),
  name: varchar('name', { length: 120 }).notNull(),
  slug: varchar('slug', { length: 140 }).notNull().unique(),
  description: text('description'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

export const post = pgTable(
  'blog_post',
  {
    id: serial('id').primaryKey(),
    title: varchar('title', { length: 200 }).notNull(),
    // Unique among live posts (the index below): a post in the trash doesn't block its slug.
    slug: varchar('slug', { length: 220 }).notNull(),
    body: text('body').notNull().default(''),
    /** Optional cover image; the admin shows an upload widget. */
    cover: fileColumn('cover'),
    published: boolean('published').notNull().default(false),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    categoryId: integer('category_id').references(() => category.id, { onDelete: 'set null' }),
    authorId: text('author_id').references(() => user.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
    /** Set while the post is in the trash (`softDelete` below). */
    deletedAt: softDeleteColumn(),
    /** Full-text search over the title (counts most) and the body, kept up to date by the database. */
    search: searchVector('search', { title: 'A', body: 'B' }),
  },
  t => [
    index('blog_post_category_id_idx').on(t.categoryId),
    uniqueIndex('blog_post_slug_live_idx').on(t.slug).where(sql`deleted_at is null`),
    searchIndex(t.search),
  ],
)

export const tag = pgTable('blog_tag', {
  id: serial('id').primaryKey(),
  name: varchar('name', { length: 60 }).notNull().unique(),
})

/** Many-to-many join table between posts and tags (edited from the post's change form). */
export const postTag = pgTable(
  'blog_post_tag',
  {
    id: serial('id').primaryKey(),
    postId: integer('post_id').notNull().references(() => post.id, { onDelete: 'cascade' }),
    tagId: integer('tag_id').notNull().references(() => tag.id, { onDelete: 'cascade' }),
  },
  t => [uniqueIndex('blog_post_tag_post_tag_idx').on(t.postId, t.tagId)],
)

/**
 * Reader comments, linked to the post and the user.
 * Exposed publicly by `server/resources/comments.ts`; moderated in the admin.
 */
export const comment = pgTable(
  'blog_comment',
  {
    id: serial('id').primaryKey(),
    postId: integer('post_id').notNull().references(() => post.id, { onDelete: 'cascade' }),
    authorId: text('author_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
    body: text('body').notNull(),
    approved: boolean('approved').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  t => [index('blog_comment_post_id_idx').on(t.postId)],
)

export const commentRelations = relations(comment, ({ one }) => ({
  post: one(post, { fields: [comment.postId], references: [post.id] }),
  author: one(user, { fields: [comment.authorId], references: [user.id] }),
}))

export const tagRelations = relations(tag, ({ many }) => ({
  posts: many(postTag),
}))

export const postTagRelations = relations(postTag, ({ one }) => ({
  post: one(post, { fields: [postTag.postId], references: [post.id] }),
  tag: one(tag, { fields: [postTag.tagId], references: [tag.id] }),
}))

export const categoryRelations = relations(category, ({ many }) => ({
  posts: many(post),
}))

export const postRelations = relations(post, ({ one, many }) => ({
  tags: many(postTag),
  comments: many(comment),
  category: one(category, { fields: [post.categoryId], references: [category.id] }),
  author: one(user, { fields: [post.authorId], references: [user.id] }),
}))

// Model options and validation.
// They live next to the tables because both the server and `pnpm manage` load this file.
// Enforced by `useModel(table)` on every create/update.
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const slugValidator = (value: string | undefined): string | undefined =>
  value !== undefined && !SLUG_RE.test(value) ? 'Use lowercase letters, numbers and hyphens only.' : undefined

defineModelMeta(category, {
  verboseName: 'category',
  verboseNamePlural: 'categories',
  ordering: ['name'],
  searchFields: ['name', 'slug'],
  validators: { slug: [slugValidator] },
})

defineModelMeta(tag, { ordering: ['name'], searchFields: ['name'] })

defineModelMeta(post, {
  ordering: ['-createdAt'],
  // What the admin search box and the posts API's `?q=` match when the search vector can't be used.
  searchFields: ['title', 'slug', 'body'],
  // Deleting moves a post to the trash (restore it from the admin); every change is recorded, field by
  // field, in the change history; `useModel(post).search()` and `?q=` use the search vector.
  softDelete: 'deletedAt',
  history: true,
  search: 'search',
  // Row-level permissions, respected by the admin, the posts API and broadcasts: editors change and
  // delete their own posts; `blog.change_any_post` (registered in admin.ts) lifts that. A new post's
  // author is the user who creates it. No `scope`: everyone may still read every post they could before.
  policy: {
    assignOwner: 'authorId',
    change: [isRowOwner('authorId'), 'blog.change_any_post'],
    delete: [isRowOwner('authorId'), 'blog.change_any_post'],
  },
  validators: {
    slug: [slugValidator],
    title: [value => (value !== undefined && value.trim().length < 3 ? 'At least 3 characters.' : undefined)],
  },
  clean(row) {
    if (row.published && !row.body?.trim()) {
      throw new ValidationError({ body: 'A published post needs a body.' })
    }
    // Stamp the publication date the first time a post is published.
    if (row.published && !row.publishedAt) return { publishedAt: new Date() }
  },
})

defineModelMeta(comment, {
  ordering: ['createdAt'],
  searchFields: ['body'],
  // Moderation, declared once: the comments API, the admin and the live comments channel all apply it.
  // Moderators (`blog.change_comment`) see every comment; signed-in users see approved comments and
  // their own pending ones; visitors see approved comments. Authors edit and delete their own.
  policy: {
    scope: ctx => (ctx.can('blog.change_comment') ? undefined : ctx.user ? or(eq(comment.approved, true), eq(comment.authorId, ctx.user.id)) : { approved: true }),
    assignOwner: 'authorId',
    change: [isRowOwner('authorId'), 'blog.change_comment'],
    delete: [isRowOwner('authorId'), 'blog.delete_comment'],
  },
  validators: {
    body: [(value) => {
      const length = value?.trim().length ?? 0
      if (value !== undefined && length < 2) return 'Write at least 2 characters.'
      if (length > 2000) return 'Keep it under 2000 characters.'
    }],
  },
})

// Signals (before save). Receivers run inside the write's transaction.
signals.preSave.connect(post, ({ instance }) => {
  if (typeof instance.title === 'string') instance.title = instance.title.trim()
})
signals.preSave.connect(comment, ({ instance }) => {
  if (typeof instance.body === 'string') instance.body = instance.body.trim()
})

// Realtime: every comment write through useModel (the site, the admin's "Approve selected", tasks) is published, after commit,
// on `comments:post:<id>`. Each subscriber receives only the comments the policy above lets them see; a comment that
// leaves their view (unapproved again) reaches them as `deleted` with just its id, so it disappears from their page.
broadcastModel(comment, {
  channel: row => `comments:post:${row.postId}`,
  // Ids only: the page re-reads the list through the `comments` resource, which applies moderation.
  serialize: row => ({ id: row.id, postId: row.postId, authorId: row.authorId, approved: row.approved }),
})

export type Category = typeof category.$inferSelect
export type Post = typeof post.$inferSelect
export type Tag = typeof tag.$inferSelect
export type Comment = typeof comment.$inferSelect
