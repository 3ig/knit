import { relations } from 'drizzle-orm'
import { boolean, index, integer, pgTable, serial, text, timestamp, uniqueIndex, varchar } from 'drizzle-orm/pg-core'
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
  category: one(category, { fields: [post.categoryId], references: [category.id] }),
  author: one(user, { fields: [post.authorId], references: [user.id] }),
}))

export type Category = typeof category.$inferSelect
export type Post = typeof post.$inferSelect
export type Tag = typeof tag.$inferSelect
