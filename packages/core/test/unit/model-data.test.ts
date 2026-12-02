/**
 * Soft delete, change history and full-text search on the model service, against the real example
 * blog schema (posts have `softDelete`, `history` and a search vector) and a real database.
 */
import { and, eq, sql } from 'drizzle-orm'
import { pgTable, serial, text, timestamp, varchar } from 'drizzle-orm/pg-core'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { category, post } from '../../../../layers/example-blog/server/database/schema'
import { account, knitHistory, user } from '../../server/database/schema'
import { buildAdminOrderBy, buildAdminWhere } from '../../server/lib/admin/filters'
import { introspectTable } from '../../server/lib/admin/introspect'
import {
  defineModelMeta,
  DoesNotExistError,
  getModelMeta,
  modelOptionProblems,
  notDeletedWhere,
  PermissionDeniedError,
  pruneHistory,
  REDACTED,
  setModelDatabase,
  setModelRequestContext,
  signals,
  softDeleteColumn,
  useModel,
  ValidationError,
  type DeleteArgs,
  type ModelActor,
  type PostSaveArgs,
} from '../../server/lib/models'
import { createTestDatabase, type TestDatabase } from '../../testing'
import { schema } from './fixtures'

let t: TestDatabase<typeof schema>
const editor = (id: string, permissions: string[] = ['blog.view_post', 'blog.change_post', 'blog.delete_post']): ModelActor =>
  ({ user: { id }, access: { isSuperuser: false, isStaff: true, permissions } })
const ada = editor('ada')
const purger = editor('pat', ['blog.view_post', 'blog.change_post', 'blog.delete_post', 'blog.hard_delete_post', 'blog.change_any_post'])
const root: ModelActor = { user: { id: 'root' }, access: { isSuperuser: true, isStaff: true, permissions: [] } }

let n = 0
const newPost = (values: Partial<typeof post.$inferInsert> = {}) => {
  n++
  return useModel(post).create({ title: `Post number ${n}`, slug: `post-${n}`, ...values })
}

beforeAll(async () => {
  t = await createTestDatabase({ schema })
  setModelDatabase(t.db)
})
beforeEach(async () => {
  await t.reset()
  for (const id of ['ada', 'pat', 'root']) await t.db.insert(user).values({ id, name: id, email: `${id}@example.com` })
})
afterAll(async () => {
  setModelDatabase(undefined)
  setModelRequestContext(undefined)
  await t.close()
})

describe('soft delete', () => {
  it('moves a deleted row to the trash: reads skip it, withDeleted/onlyDeleted see it', async () => {
    const posts = useModel(post)
    const keep = await newPost()
    const gone = await newPost()
    const deleted = await posts.delete(gone.id)
    expect(deleted.deletedAt).toBeInstanceOf(Date)

    expect((await posts.find()).map(p => p.id)).toEqual([keep.id])
    expect(await posts.count()).toBe(1)
    expect(await posts.exists({ id: gone.id })).toBe(false)
    await expect(posts.get(gone.id)).rejects.toBeInstanceOf(DoesNotExistError)
    expect((await posts.paginate({})).total).toBe(1)

    expect((await posts.withDeleted().get(gone.id)).deletedAt).toBeInstanceOf(Date)
    expect(await posts.withDeleted().count()).toBe(2)
    expect((await posts.onlyDeleted().find()).map(p => p.id)).toEqual([gone.id])
    // The row is still in the table.
    expect(await t.db.$count(post)).toBe(2)
    expect(await t.db.$count(post, notDeletedWhere(post))).toBe(1)
    expect(await t.db.$count(post, notDeletedWhere(post, 'only'))).toBe(1)
  })

  it('a second delete of a trashed row is "not found"; update can\'t reach it either', async () => {
    const row = await newPost()
    await useModel(post).delete(row.id)
    await expect(useModel(post).delete(row.id)).rejects.toBeInstanceOf(DoesNotExistError)
    await expect(useModel(post).update(row.id, { title: 'Changed in the trash' })).rejects.toBeInstanceOf(DoesNotExistError)
  })

  it('fires the delete signals with soft: true, and restore fires postSave with restored: true', async () => {
    const seen: string[] = []
    const onDelete = ({ soft, instance }: DeleteArgs<typeof post>) => {
      seen.push(`delete:${soft}:${instance.deletedAt ? 'stamped' : 'live'}`)
    }
    const onSave = ({ restored, created, existing }: PostSaveArgs<typeof post>) => {
      seen.push(`save:${created}:${Boolean(restored)}:${existing?.deletedAt ? 'from-trash' : 'live'}`)
    }
    const off = [signals.postDelete.connect(post, onDelete), signals.postSave.connect(post, onSave)]
    try {
      const row = await newPost()
      await useModel(post).delete(row.id)
      const restored = await useModel(post).restore(row.id)
      expect(restored.deletedAt).toBeNull()
      expect((await useModel(post).get(row.id)).id).toBe(row.id)
      expect(seen).toEqual(['save:true:false:live', 'delete:true:stamped', 'save:false:true:from-trash'])
    }
    finally {
      for (const disconnect of off) disconnect()
    }
  })

  it('restore of a live row is "not found"', async () => {
    const row = await newPost()
    await expect(useModel(post).restore(row.id)).rejects.toBeInstanceOf(DoesNotExistError)
  })

  it('bulkDelete moves every matching row to the trash', async () => {
    const a = await newPost()
    const b = await newPost()
    expect(await useModel(post).bulkDelete([a.id, b.id])).toBe(2)
    expect(await useModel(post).count()).toBe(0)
    expect(await useModel(post).onlyDeleted().count()).toBe(2)
  })

  it('hardDelete removes the row for good, and needs the hard_delete permission when acting as someone', async () => {
    const mine = await useModel(post).as(ada).create({ title: 'Ada owns this', slug: 'ada-owns' })
    await useModel(post).as(ada).delete(mine.id)
    // Ada may delete her post (to the trash), but not for good.
    await expect(useModel(post).as(ada).hardDelete(mine.id)).rejects.toBeInstanceOf(PermissionDeniedError)
    await expect(useModel(post).as(ada).hardDelete(mine.id)).rejects.toMatchObject({ statusCode: 403 })
    expect(await useModel(post).withDeleted().exists({ id: mine.id })).toBe(true)
    // A holder of the permission (and the policy's delete rule) may, as may a superuser and plain useModel.
    await useModel(post).as(purger).hardDelete(mine.id)
    expect(await useModel(post).withDeleted().exists({ id: mine.id })).toBe(false)
    const other = await newPost()
    await useModel(post).as(root).hardDelete(other.id)
    const third = await newPost()
    await useModel(post).hardDelete(third.id)
    expect(await t.db.$count(post)).toBe(0)
    await expect(useModel(post).hardDelete(third.id)).rejects.toBeInstanceOf(DoesNotExistError)
  })

  it('a trashed post does not block its slug (partial unique index); restoring it then clashes', async () => {
    const first = await newPost({ slug: 'taken' })
    await useModel(post).delete(first.id)
    await newPost({ slug: 'taken' })
    const error = await useModel(post).restore(first.id).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ValidationError)
    expect((error as ValidationError).fieldErrors['slug']).toBeDefined()
  })

  it('the trash methods need softDelete (KNIT_E1306)', async () => {
    expect(() => useModel(category).withDeleted()).toThrow(/KNIT_E1306|no soft delete/)
    await expect(useModel(category).restore(1)).rejects.toThrow(/no soft delete/)
  })

  it('defineModelMeta checks the softDelete and search columns (KNIT_E1305)', () => {
    const table = pgTable('blog_bad', { id: serial('id').primaryKey(), title: text('title'), at: timestamp('at').notNull() })
    expect(() => defineModelMeta(table, { softDelete: 'title' as never })).toThrow(/nullable timestamp/)
    expect(() => defineModelMeta(table, { softDelete: 'at' })).toThrow(/nullable timestamp/)
    expect(() => defineModelMeta(table, { softDelete: 'missing' as never })).toThrow(/not a column/)
    expect(() => defineModelMeta(table, { search: 'title' })).toThrow(/searchVector/)
  })

  it('check warns about a plain unique constraint on a soft-delete model', () => {
    expect(modelOptionProblems(post)).toEqual([])
    const table = pgTable('blog_page', { id: serial('id').primaryKey(), slug: varchar('slug', { length: 50 }).notNull().unique(), deletedAt: softDeleteColumn() })
    defineModelMeta(table, { softDelete: 'deletedAt' })
    const problems = modelOptionProblems(table)
    expect(problems).toHaveLength(1)
    expect(problems[0]).toMatchObject({ level: 'warn' })
    expect(problems[0]!.hint).toContain('where(sql`deleted_at is null`)')
  })

  it('admin introspection marks the model and keeps the trash stamp read-only, the search vector hidden', () => {
    const info = introspectTable(post)
    expect(info.meta.softDelete).toBe('deletedAt')
    expect(info.meta.fullTextSearch).toBe(true)
    expect(info.meta.fields.find(f => f.key === 'deletedAt')?.readonly).toBe(true)
    expect(info.meta.fields.some(f => f.key === 'search')).toBe(false)
    expect(info.writableKeys).not.toContain('deletedAt')
  })
})

describe('change history', () => {
  const entries = (id: number) => useModel(post).history(id)

  it('records create, update, soft delete, restore and delete with field-level changes', async () => {
    const row = await useModel(post).as(ada).create({ title: 'Recorded', slug: 'recorded', body: 'First' })
    await useModel(post).as(ada).update(row.id, { body: 'Second' })
    // A save that changes nothing records nothing.
    await useModel(post).as(ada).update(row.id, { body: 'Second' })
    await useModel(post).as(ada).delete(row.id)
    await useModel(post).restore(row.id)
    await useModel(post).hardDelete(row.id)

    const history = await entries(row.id)
    expect(history.map(h => h.action)).toEqual(['delete', 'restore', 'soft_delete', 'update', 'create'])
    const [hard, restore, trash, update, create] = history
    expect(create!.userId).toBe('ada')
    expect(create!.changes['title']).toEqual([null, 'Recorded'])
    expect(create!.changes['authorId']).toEqual([null, 'ada'])
    expect(update!.changes).toEqual({ body: ['First', 'Second'] })
    expect(Object.keys(trash!.changes)).toEqual(['deletedAt'])
    expect(trash!.changes['deletedAt']![0]).toBeNull()
    expect(typeof trash!.changes['deletedAt']![1]).toBe('string')
    expect(restore!.changes['deletedAt']![1]).toBeNull()
    expect(restore!.userId).toBeNull()
    expect(hard!.changes['title']).toEqual(['Recorded', null])
    // Generated and $onUpdate columns are not recorded.
    for (const entry of history) {
      expect(entry.changes).not.toHaveProperty('search')
      expect(entry.changes).not.toHaveProperty('updatedAt')
    }
    expect(history.every(h => h.table === 'blog_post' && h.objectId === String(row.id))).toBe(true)
  })

  it('a rolled-back write leaves no history', async () => {
    const off = signals.postSave.connect(post, ({ instance }) => {
      if (instance.title === 'Roll me back') throw new Error('nope')
    })
    try {
      const row = await newPost()
      await expect(useModel(post).update(row.id, { title: 'Roll me back' })).rejects.toThrow('nope')
      await expect(newPost({ title: 'Roll me back' })).rejects.toThrow('nope')
      expect((await entries(row.id)).map(h => h.action)).toEqual(['create'])
      expect(await t.db.$count(knitHistory)).toBe(1)
    }
    finally {
      off()
    }
  })

  it('takes the user and request id from the request context for plain useModel writes', async () => {
    setModelRequestContext(() => ({ actor: ada, requestId: 'req-42' }))
    try {
      const row = await newPost()
      const [entry] = await entries(row.id)
      expect(entry).toMatchObject({ userId: 'ada', requestId: 'req-42' })
    }
    finally {
      setModelRequestContext(undefined)
    }
  })

  it('redacts excluded fields, secret-looking fields and files', async () => {
    const original = getModelMeta(post)
    defineModelMeta(post, { history: { exclude: ['body'] } })
    defineModelMeta(account, { history: true })
    try {
      const row = await newPost({ body: 'Private draft', cover: { key: '2026/12/a/cover.png', name: 'cover.png', size: 10, type: 'image/png' } })
      const [created] = await entries(row.id)
      expect(created!.changes).not.toHaveProperty('body')
      expect(created!.changes['cover']).toEqual([null, { key: '2026/12/a/cover.png' }])

      const acc = await useModel(account).create({ id: 'acc-1', accountId: 'ada', providerId: 'credential', userId: 'ada', password: 'hashed-secret', accessToken: 'tok' })
      const [accountEntry] = await useModel(account).history(acc.id)
      expect(accountEntry!.changes['password']).toEqual([null, REDACTED])
      expect(accountEntry!.changes['accessToken']).toEqual([null, REDACTED])
      expect(accountEntry!.changes['providerId']).toEqual([null, 'credential'])
    }
    finally {
      defineModelMeta(post, { history: original.history })
      defineModelMeta(account, { history: undefined })
    }
  })

  it('history() acting as someone needs a row they may see', async () => {
    const original = getModelMeta(post)
    defineModelMeta(post, { policy: { ...original.policy, scope: ctx => ({ authorId: ctx.user?.id }) } })
    try {
      const row = await useModel(post).as(purger).create({ title: 'Pat only', slug: 'pat-only' })
      await expect(useModel(post).as(ada).history(row.id)).rejects.toBeInstanceOf(DoesNotExistError)
      expect(await useModel(post).as(purger).history(row.id)).toHaveLength(1)
    }
    finally {
      defineModelMeta(post, { policy: original.policy })
    }
  })

  it('pruneHistory deletes entries older than the given days', async () => {
    const row = await newPost()
    await t.db.update(knitHistory).set({ time: sql`now() - interval '40 days'` }).where(eq(knitHistory.objectId, String(row.id)))
    await useModel(post).update(row.id, { title: 'Recent change' })
    expect(await pruneHistory(t.db, 0)).toBe(0)
    expect(await pruneHistory(t.db, 30)).toBe(1)
    expect((await entries(row.id)).map(h => h.action)).toEqual(['update'])
  })
})

describe('full-text search', () => {
  beforeEach(async () => {
    await newPost({ title: 'Layers are apps', body: 'Each layer brings its models and pages.', published: true })
    await newPost({ title: 'Deploying', body: 'A short note about layers and hosting.', published: true })
    await newPost({ title: 'Unrelated', body: 'Nothing to see here.' })
  })

  it('search() ranks title matches above body matches and stems words', async () => {
    const hits = await useModel(post).search('layer')
    expect(hits.map(h => h.title)).toEqual(['Layers are apps', 'Deploying'])
    expect(hits[0]!.rank).toBeGreaterThan(hits[1]!.rank)
    expect(await useModel(post).search('   ')).toEqual([])
    expect(await useModel(post).search('"hosting layers"')).toEqual([])
    expect((await useModel(post).search('layers -hosting')).map(h => h.title)).toEqual(['Layers are apps'])
  })

  it('search() takes a filter, a limit and a headline', async () => {
    const [hit] = await useModel(post).search('hosting', { where: { published: true }, limit: 1, headline: 'body' })
    expect(hit!.title).toBe('Deploying')
    expect(hit!.headline).toContain('<b>hosting</b>')
  })

  it('find, count and paginate accept `search`; rows in the trash are not found', async () => {
    expect((await useModel(post).find({ search: 'layers' })).map(p => p.title)).toEqual(['Layers are apps', 'Deploying'])
    const page = await useModel(post).paginate({ search: 'layers' }, { perPage: 1 })
    expect(page).toMatchObject({ total: 2, pages: 2 })
    expect(page.items[0]!.title).toBe('Layers are apps')
    const deploying = await useModel(post).get({ slug: `post-${n - 1}` })
    await useModel(post).delete(deploying.id)
    expect((await useModel(post).search('layers')).map(h => h.title)).toEqual(['Layers are apps'])
  })

  it('needs a search vector (KNIT_E1307)', async () => {
    await expect(useModel(category).search('news')).rejects.toThrow(/no search vector/)
  })

  it('the admin ?q= matches the vector, best first without ?sort=, and still matches parts of searchFields', async () => {
    const info = introspectTable(post)
    const run = (query: Record<string, string>) => t.db.select({ title: post.title }).from(post)
      .where(and(buildAdminWhere(info, query), notDeletedWhere(post)))
      .orderBy(...buildAdminOrderBy(info, query['sort'], query))
    expect((await run({ q: 'layer' })).map(r => r.title)).toEqual(['Layers are apps', 'Deploying'])
    expect((await run({ q: 'layer', sort: 'title' })).map(r => r.title)).toEqual(['Deploying', 'Layers are apps'])
    // A partial word is not a full-text match, but the ILIKE over searchFields still finds it.
    expect((await run({ q: 'Unrel' })).map(r => r.title)).toEqual(['Unrelated'])
  })
})
