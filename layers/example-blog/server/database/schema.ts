import { relations } from 'drizzle-orm'
import { boolean, index, integer, pgTable, serial, text, timestamp, varchar } from 'drizzle-orm/pg-core'
import { defineModelMeta, signals, ValidationError } from '@framework/core/models'
import { user } from '@framework/core/schema'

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
    slug: varchar('slug', { length: 220 }).notNull().unique(),
    body: text('body').notNull().default(''),
    published: boolean('published').notNull().default(false),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    categoryId: integer('category_id').references(() => category.id, { onDelete: 'set null' }),
    authorId: text('author_id').references(() => user.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  t => [index('blog_post_category_id_idx').on(t.categoryId)],
)

export const categoryRelations = relations(category, ({ many }) => ({
  posts: many(post),
}))

export const postRelations = relations(post, ({ one }) => ({
  category: one(category, { fields: [post.categoryId], references: [category.id] }),
  author: one(user, { fields: [post.authorId], references: [user.id] }),
}))

// Model options and validation (Django: `class Meta`, field validators, `Model.clean()`).
// They live next to the tables because both the server and `pnpm manage` load this file.
// Enforced by `useModel(table)` on every create/update.
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const slugValidator = (value: string | undefined): string | undefined =>
  value !== undefined && !SLUG_RE.test(value) ? 'Use lowercase letters, numbers and hyphens only.' : undefined

defineModelMeta(category, {
  verboseName: 'category',
  verboseNamePlural: 'categories',
  ordering: ['name'],
  validators: { slug: [slugValidator] },
})

defineModelMeta(post, {
  ordering: ['-createdAt'],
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

// Signals (Django: pre_save). Receivers run inside the write's transaction.
signals.preSave.connect(post, ({ instance }) => {
  if (typeof instance.title === 'string') instance.title = instance.title.trim()
})

export type Category = typeof category.$inferSelect
export type Post = typeof post.$inferSelect
