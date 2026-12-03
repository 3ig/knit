/**
 * Cursor pagination: `useModel().paginateCursor()` and the keyset helpers, against a real database.
 */
import { sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { columnsOf, decodeCursor, encodeCursor, InvalidCursorError, keysetTerms, useModel, type ModelDatabase } from '../../server/lib/models'
import { createTestDatabase, type TestDatabase } from '../../testing'
import { blogSchema, schema } from './fixtures'

let t: TestDatabase<typeof schema>
const { post, category } = blogSchema
const db = (): ModelDatabase => t.db as unknown as ModelDatabase
const posts = (): ReturnType<typeof useModel<typeof post>> => useModel(post, { db: db() })

/** Every page of a cursor list, as the ids in order. */
async function walk(query: Parameters<ReturnType<typeof posts>['paginateCursor']>[0], perPage: number): Promise<{ ids: number[], pages: number }> {
  const ids: number[] = []
  let after: string | null = null
  let pages = 0
  do {
    const page = await posts().paginateCursor(query, { after, perPage })
    expect(page.items.length).toBeLessThanOrEqual(perPage)
    ids.push(...page.items.map(p => p.id))
    after = page.next
    pages++
    expect(pages).toBeLessThan(100)
  } while (after)
  return { ids, pages }
}

const all = async (orderBy: ReturnType<typeof sql>): Promise<number[]> =>
  (await t.db.select({ id: post.id }).from(post).where(sql`deleted_at is null`).orderBy(orderBy)).map(r => r.id)

beforeAll(async () => {
  t = await createTestDatabase({ schema })
  const [news, tips] = await t.db.insert(category).values([{ name: 'News', slug: 'news' }, { name: 'Tips', slug: 'tips' }]).returning()
  // 23 posts. Titles repeat (ties), half have no publication date (nulls), and three share one
  // timestamp down to the microsecond boundary a JS Date can't hold.
  await t.db.insert(post).values(Array.from({ length: 23 }, (_, i) => ({
    title: `Post ${String(i % 5).padStart(2, '0')}`,
    slug: `post-${i}`,
    body: i % 3 === 0 ? 'knitting needles' : 'something else',
    published: i % 2 === 0,
    publishedAt: i % 2 === 0 ? new Date(Date.UTC(2026, 0, 1 + (i % 7))) : null,
    categoryId: i % 4 === 0 ? news!.id : (i % 4 === 1 ? tips!.id : null),
  })))
  await t.db.execute(sql`update blog_post set created_at = timestamptz '2026-03-01 10:00:00.123456+00' + (id % 3) * interval '1 microsecond'`)
  await t.db.execute(sql`update blog_post set deleted_at = now() where slug = 'post-22'`)
})
afterAll(async () => {
  await t.close()
})

describe('paginateCursor', () => {
  it('walks every row once, in order, for ascending, descending and mixed orderings', async () => {
    expect((await walk({ orderBy: 'id' }, 5)).ids).toEqual(await all(sql`id asc`))
    expect((await walk({ orderBy: '-id' }, 5)).ids).toEqual(await all(sql`id desc`))
    expect((await walk({ orderBy: 'title' }, 4)).ids).toEqual(await all(sql`title asc, id asc`))
    expect((await walk({ orderBy: ['-title', 'slug'] }, 4)).ids).toEqual(await all(sql`title desc, slug asc, id asc`))
    expect((await walk({ orderBy: ['title', '-id'] }, 3)).ids).toEqual(await all(sql`title asc, id desc`))
  })

  it('handles columns with nulls: last ascending, first descending', async () => {
    expect((await walk({ orderBy: 'publishedAt' }, 4)).ids).toEqual(await all(sql`published_at asc, id asc`))
    expect((await walk({ orderBy: '-publishedAt' }, 4)).ids).toEqual(await all(sql`published_at desc, id asc`))
    expect((await walk({ orderBy: ['-categoryId', 'publishedAt'] }, 3)).ids).toEqual(await all(sql`category_id desc, published_at asc, id asc`))
  })

  it('keeps timestamps exact, so rows a microsecond apart are neither repeated nor skipped', async () => {
    const { ids } = await walk({ orderBy: 'createdAt' }, 2)
    expect(ids).toEqual(await all(sql`created_at asc, id asc`))
    expect(new Set(ids).size).toBe(ids.length)
    expect((await walk({ orderBy: '-createdAt' }, 2)).ids).toEqual(await all(sql`created_at desc, id asc`))
  })

  it('uses the model\'s ordering by default, applies where and search, and leaves out the trash', async () => {
    const everything = await walk(undefined, 6)
    expect(everything.ids).toEqual(await all(sql`created_at desc, id asc`))
    expect(everything.ids).toHaveLength(22)
    expect(everything.pages).toBe(4)

    const published = await walk({ where: { published: true }, orderBy: 'id' }, 4)
    expect(published.ids).toEqual((await t.db.select({ id: post.id }).from(post).where(sql`published and deleted_at is null`).orderBy(post.id)).map(r => r.id))

    const found = await walk({ search: 'needles', orderBy: '-id' }, 3)
    expect(found.ids.length).toBeGreaterThan(3)
    expect(found.ids).toEqual((await t.db.select({ id: post.id }).from(post).where(sql`body like 'knitting%' and deleted_at is null`).orderBy(sql`id desc`)).map(r => r.id))
  })

  it('says null on the last page, and on an exact fit', async () => {
    const page = await posts().paginateCursor({ orderBy: 'id' }, { perPage: 22 })
    expect(page.items).toHaveLength(22)
    expect(page.next).toBeNull()
    const empty = await posts().paginateCursor({ where: { slug: 'nope' } })
    expect(empty).toEqual({ items: [], next: null, perPage: 25 })
  })

  it('refuses a cursor that is malformed or made for another ordering', async () => {
    const first = await posts().paginateCursor({ orderBy: 'title' }, { perPage: 2 })
    await expect(posts().paginateCursor({ orderBy: '-title' }, { after: first.next })).rejects.toBeInstanceOf(InvalidCursorError)
    await expect(posts().paginateCursor({ orderBy: 'title' }, { after: 'not-a-cursor' })).rejects.toMatchObject({ statusCode: 400 })
    await expect(posts().paginateCursor({ orderBy: 'title' }, { after: Buffer.from('{"o":"title,id","v":[1,2]}').toString('base64url') })).rejects.toMatchObject({ statusCode: 400 })
    // Right shape, wrong values: caught before, or by, the database.
    const terms = keysetTerms(columnsOf(post), ['createdAt'], 'id')
    await expect(posts().paginateCursor({ orderBy: 'createdAt' }, { after: encodeCursor(terms, ['yesterday', '1']) })).rejects.toMatchObject({ statusCode: 400 })
    await expect(posts().paginateCursor({ orderBy: 'createdAt' }, { after: encodeCursor(terms, ['2026-13-45 99:00:00+00', '1']) })).rejects.toMatchObject({ statusCode: 400 })
    await expect(posts().paginateCursor({ orderBy: 'createdAt' }, { after: encodeCursor(terms, [null, '1']) })).rejects.toMatchObject({ statusCode: 400 })
    await expect(posts().paginateCursor({ orderBy: 'id' }, { after: encodeCursor(keysetTerms(columnsOf(post), ['id'], 'id'), ['1; drop table blog_post']) })).rejects.toMatchObject({ statusCode: 400 })
    expect(await posts().count()).toBe(22)
  })

  it('orders by field names only', async () => {
    await expect(posts().paginateCursor({ orderBy: sql`random()` })).rejects.toThrow(/KNIT_E1303|field names only/)
    await expect(posts().paginateCursor({ orderBy: 'nope' as 'id' })).rejects.toThrow(/Unknown field/)
  })
})

describe('keyset terms and cursors', () => {
  it('ends with the primary key and drops what follows it', () => {
    const columns = columnsOf(post)
    const names = (ordering: string[]): string[] => keysetTerms(columns, ordering, 'id').map(t => `${t.descending ? '-' : ''}${t.key}`)
    expect(names([])).toEqual(['id'])
    expect(names(['-title'])).toEqual(['-title', 'id'])
    expect(names(['title', '-id', 'slug'])).toEqual(['title', '-id'])
    expect(names(['title', 'title'])).toEqual(['title', 'id'])
  })

  it('round-trips values, nulls included', () => {
    const terms = keysetTerms(columnsOf(post), ['-publishedAt'], 'id')
    expect(decodeCursor(terms, encodeCursor(terms, [null, '7']))).toEqual([null, '7'])
    expect(decodeCursor(terms, encodeCursor(terms, ['2026-01-01 00:00:00+00', '7']))).toEqual(['2026-01-01 00:00:00+00', '7'])
  })
})
