import { relations } from 'drizzle-orm'
import { boolean, index, integer, pgTable, serial, text, timestamp, varchar } from 'drizzle-orm/pg-core'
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

export type Category = typeof category.$inferSelect
export type Post = typeof post.$inferSelect
