/**
 * Example app test. Copy this pattern into your own layers:
 * a fresh in-memory database per file, typed factories, and plain Drizzle queries.
 */
import { useModel, ValidationError } from '@knit-framework/core/models'
import * as coreSchema from '@knit-framework/core/schema'
import { createTestDatabase, defineFactory, type TestDatabase } from '@knit-framework/core/testing'
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import * as blogSchema from '../server/database/schema'
import comments from '../server/resources/comments'
import { wordCount } from '../server/tasks/blog'

const schema = { ...coreSchema, ...blogSchema }
const categories = defineFactory(blogSchema.category, n => ({ name: `Category ${n}`, slug: `category-${n}` }))
const posts = defineFactory(blogSchema.post, n => ({ title: `Post ${n}`, slug: `post-${n}` }))

let t: TestDatabase<typeof schema>
beforeAll(async () => {
  t = await createTestDatabase({ schema })
})
beforeEach(() => t.reset())
afterAll(() => t.close())

describe('blog', () => {
  it('lists only published posts, newest first, with their category', async () => {
    const news = await categories.create(t.db, { name: 'News' })
    await posts.create(t.db, { title: 'Draft', published: false })
    await posts.create(t.db, { title: 'Old', published: true, publishedAt: new Date('2026-01-01'), categoryId: news.id })
    await posts.create(t.db, { title: 'New', published: true, publishedAt: new Date('2026-06-01'), categoryId: news.id })

    const published = await t.db.query.post.findMany({
      where: eq(blogSchema.post.published, true),
      orderBy: (p, { desc }) => desc(p.publishedAt),
      with: { category: true },
    })

    expect(published.map(p => p.title)).toEqual(['New', 'Old'])
    expect(published[0]?.category?.name).toBe('News')
  })

  it('nulls a post’s category when the category is deleted', async () => {
    const tmp = await categories.create(t.db)
    const post = await posts.create(t.db, { categoryId: tmp.id })
    await t.db.delete(blogSchema.category).where(eq(blogSchema.category.id, tmp.id))
    const [reloaded] = await t.db.select().from(blogSchema.post).where(eq(blogSchema.post.id, post.id))
    expect(reloaded?.categoryId).toBeNull()
  })

  // Posts are a soft-delete model: raw reads narrow themselves with `notDeletedWhere(post)`.
  it('a post in the trash is gone for the word-count task and closed for comments', async () => {
    const post = await posts.create(t.db, { title: 'Trashed', body: 'three little words', published: true })
    const context = { db: t.db, log: () => {} } as unknown as Parameters<typeof wordCount.definition.run>[1]
    const commenting = { db: t.db, user: { id: 'reader' } } as unknown as Parameters<NonNullable<typeof comments.options.beforeCreate>>[1]
    const comment = (): unknown => comments.options.beforeCreate!({ postId: post.id, body: 'Nice post' }, commenting)

    expect(await wordCount.definition.run({ postId: post.id }, context)).toMatchObject({ words: 3 })
    expect(await comment()).toMatchObject({ postId: post.id, authorId: 'reader' })

    await useModel(blogSchema.post, { db: t.db }).delete(post.id)
    await expect(wordCount.definition.run({ postId: post.id }, context)).rejects.toThrow(/does not exist/)
    const error = await Promise.resolve().then(comment).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ValidationError)
    expect((error as ValidationError).fieldErrors['postId']).toBeDefined()
  })
})
