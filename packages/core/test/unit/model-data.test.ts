/**
 * Soft delete, change history and full-text search on the model service, against the real example
 * blog schema (posts have `softDelete`, `history` and a search vector) and a real database.
 */
import { and, eq, inArray, sql } from 'drizzle-orm'
import { jsonb, pgTable, serial, text, timestamp, varchar } from 'drizzle-orm/pg-core'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { category, post } from '../../../../layers/example-blog/server/database/schema'
// Core's own admin registrations: the "History entries" model and its row-level scope.
import '../../admin'
import { account, knitHistory, user } from '../../server/database/schema'
import { registerAdminModel } from '../../server/lib/admin'
import { buildAdminOrderBy, buildAdminWhere, searchableVector } from '../../server/lib/admin/filters'
import { introspectModel, introspectTable, type IntrospectedModel } from '../../server/lib/admin/introspect'
import { adminShowsHistoryFields, deletedRowHistoryHidden, mergeModelHistory } from '../../server/lib/admin/log'
import { buildAdminEntry, type AdminDatabase, type RegisteredAdminModel } from '../../server/lib/admin/registry'
import {
  defineModelMeta,
  DoesNotExistError,
  getModelMeta,
  HISTORY_META_KEY,
  historyChanges,
  modelOptionProblems,
  notDeletedWhere,
  PermissionDeniedError,
  policyContext,
  pruneHistory,
  purgeHistory,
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
import { defineResource, type ResourceDefinition } from '../../server/lib/resources'
import { resourceInfo } from '../../server/lib/resources/introspect'
import { resourceFilterWhere } from '../../server/lib/resources/service'
import { createTestDatabase, type TestDatabase } from '../../testing'
import { schema } from './fixtures'

let t: TestDatabase<typeof schema>
const editor = (id: string, permissions: string[] = ['blog.view_post', 'blog.change_post', 'blog.delete_post']): ModelActor =>
  ({ user: { id }, access: { isSuperuser: false, isStaff: true, permissions } })
const ada = editor('ada')
const purger = editor('pat', ['blog.view_post', 'blog.change_post', 'blog.delete_post', 'blog.hard_delete_post', 'blog.change_any_post'])
const root: ModelActor = { user: { id: 'root' }, access: { isSuperuser: true, isStaff: true, permissions: [] } }

/** An admin registration that is not added to the registry. */
const adminEntry: typeof buildAdminEntry = (table, config) => buildAdminEntry(table, config)
const untyped = (entry: unknown): RegisteredAdminModel => entry as RegisteredAdminModel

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

  it('the trash stamp cannot be written: create and update refuse a value for it, from input or not', async () => {
    const posts = useModel(post)
    const row = await newPost()
    const stamp = new Date('2026-01-01T00:00:00Z')
    const seen: string[] = []
    const off = signals.postDelete.connect(post, () => {
      seen.push('deleted')
    })
    try {
      for (const write of [
        () => posts.updateFromInput(row.id, { deletedAt: stamp.toISOString() }),
        () => posts.updateFromInput(row.id, { title: 'Sneaked into the trash', deletedAt: stamp.toISOString() }),
        () => posts.update(row.id, { deletedAt: stamp }),
        () => posts.createFromInput({ title: 'Born in the trash', slug: 'born-in-the-trash', deletedAt: stamp.toISOString() }),
        () => posts.create({ title: 'Born in the trash', slug: 'born-in-the-trash', deletedAt: stamp }),
        // Acting as someone whose `delete` rule would refuse: the write is no way around it either.
        () => posts.as(editor('eve')).updateFromInput(row.id, { deletedAt: stamp.toISOString() }),
      ]) {
        const error = await write().catch((e: unknown) => e)
        expect(error).toBeInstanceOf(ValidationError)
        expect(error).toMatchObject({ statusCode: 422 })
        expect((error as ValidationError).fieldErrors['deletedAt']).toBeDefined()
      }
      // Nothing was trashed or created, no delete signal fired, and history has only the create.
      expect((await posts.get(row.id)).deletedAt).toBeNull()
      expect(await posts.withDeleted().count()).toBe(1)
      expect(seen).toEqual([])
      expect((await posts.history(row.id)).map(h => h.action)).toEqual(['create'])
      // `null` is what a live row holds: accepted, and it changes nothing.
      expect((await posts.updateFromInput(row.id, { title: 'Still live', deletedAt: null })).deletedAt).toBeNull()
      expect((await posts.create({ title: 'Live from the start', slug: 'live-from-the-start', deletedAt: null })).deletedAt).toBeNull()
      // delete() and restore() still set and clear it.
      expect((await posts.delete(row.id)).deletedAt).toBeInstanceOf(Date)
      expect((await posts.restore(row.id)).deletedAt).toBeNull()
    }
    finally {
      off()
    }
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

    const history = await entries(row.id)
    expect(history.map(h => h.action)).toEqual(['restore', 'soft_delete', 'update', 'create'])
    const [restore, trash, update, create] = history
    expect(create!.userId).toBe('ada')
    expect(create!.changes['title']).toEqual([null, 'Recorded'])
    expect(create!.changes['authorId']).toEqual([null, 'ada'])
    expect(update!.changes).toEqual({ body: ['First', 'Second'] })
    expect(Object.keys(trash!.changes)).toEqual(['deletedAt'])
    expect(trash!.changes['deletedAt']![0]).toBeNull()
    expect(typeof trash!.changes['deletedAt']![1]).toBe('string')
    expect(restore!.changes['deletedAt']![1]).toBeNull()
    expect(restore!.userId).toBeNull()
    // Generated and $onUpdate columns are not recorded.
    for (const entry of history) {
      expect(entry.changes).not.toHaveProperty('search')
      expect(entry.changes).not.toHaveProperty('updatedAt')
    }
    expect(history.every(h => h.table === 'blog_post' && h.objectId === String(row.id))).toBe(true)
  })

  it('hardDelete erases the row\'s history: the delete is recorded without values, earlier entries are deleted', async () => {
    const row = await useModel(post).as(ada).create({ title: 'Erase me', slug: 'erase-me', body: 'Personal data' })
    await useModel(post).as(ada).update(row.id, { body: 'More personal data' })
    const other = await newPost()
    await useModel(post).as(purger).hardDelete(row.id)

    const history = await entries(row.id)
    expect(history.map(h => h.action)).toEqual(['delete'])
    expect(history[0]).toMatchObject({ userId: 'pat', objectId: String(row.id), changes: {} })
    // Nothing of the row is left in the table, and other rows keep their history.
    const stored = await t.db.select().from(knitHistory)
    expect(JSON.stringify(stored)).not.toMatch(/Erase me|ersonal data|erase-me/)
    expect((await entries(other.id)).map(h => h.action)).toEqual(['create'])
  })

  it('history: { purgeOnHardDelete: false } keeps the earlier entries; the delete still records no values', async () => {
    const original = getModelMeta(post)
    defineModelMeta(post, { history: { purgeOnHardDelete: false } })
    try {
      const row = await newPost({ title: 'Kept on record' })
      await useModel(post).hardDelete(row.id)
      const history = await entries(row.id)
      expect(history.map(h => h.action)).toEqual(['delete', 'create'])
      expect(history[0]!.changes).toEqual({})
      expect(history[1]!.changes['title']).toEqual([null, 'Kept on record'])
    }
    finally {
      defineModelMeta(post, { history: original.history })
    }
  })

  it('a delete on a model without soft delete records the last values; purgeHistory() erases them', async () => {
    defineModelMeta(category, { history: true })
    try {
      const row = await useModel(category).create({ name: 'Short lived', slug: 'short-lived' })
      const kept = await useModel(category).create({ name: 'Staying', slug: 'staying' })
      await useModel(category).delete(row.id)
      const history = await useModel(category).history(row.id)
      expect(history.map(h => h.action)).toEqual(['delete', 'create'])
      expect(history[0]!.changes['name']).toEqual(['Short lived', null])
      expect(await purgeHistory(t.db, category, row.id)).toBe(2)
      expect(await useModel(category).history(row.id)).toEqual([])
      expect(await useModel(category).history(kept.id)).toHaveLength(1)
    }
    finally {
      defineModelMeta(category, { history: undefined })
    }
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

  it('names the admin as the writer while impersonating, and keeps who they acted as', async () => {
    setModelRequestContext(() => ({ actor: ada, requestId: 'req-7', impersonatedBy: 'root' }))
    try {
      // The request's own actor (the impersonated user), passed explicitly as the admin and resources do.
      const row = await useModel(post).as(ada).create({ title: 'Written as Ada', slug: 'written-as-ada' })
      // A plain write takes the actor from the request.
      await useModel(post).update(row.id, { title: 'Changed as Ada' })
      // Another actor in the same request is not the impersonated session.
      await useModel(post).as(purger).update(row.id, { title: 'Changed by Pat' })
      const [byPat, update, create] = await entries(row.id)
      expect(create).toMatchObject({ userId: 'root', impersonatedUserId: 'ada', requestId: 'req-7' })
      expect(update).toMatchObject({ userId: 'root', impersonatedUserId: 'ada' })
      expect(byPat!.userId).toBe('pat')
      expect(byPat).not.toHaveProperty('impersonatedUserId')
      // `changes` names fields only; the fact is stored under a reserved key of the stored row.
      expect(Object.keys(update!.changes)).toEqual(['title'])
      const [stored] = await t.db.select().from(knitHistory).where(eq(knitHistory.id, update!.id))
      expect(stored!.changes[HISTORY_META_KEY]).toEqual([null, { impersonating: 'ada' }])
    }
    finally {
      setModelRequestContext(undefined)
    }
  })

  it('an actor who is not a user (a service actor) does not fail the write: the entry has no user', async () => {
    const service: ModelActor = { user: { id: 'svc-importer' }, access: { isSuperuser: true, isStaff: false, permissions: [] } }
    setModelRequestContext(() => ({ actor: service, requestId: null }))
    try {
      const row = await newPost({ title: 'Imported' })
      await useModel(post).update(row.id, { title: 'Imported again' })
      const [update, create] = await entries(row.id)
      expect(create).toMatchObject({ userId: null, actorId: 'svc-importer' })
      expect(create!.changes['title']).toEqual([null, 'Imported'])
      expect(update).toMatchObject({ userId: null, actorId: 'svc-importer', changes: { title: ['Imported', 'Imported again'] } })
      // A real user still gets their id, and no `actorId`.
      setModelRequestContext(() => ({ actor: ada, requestId: null }))
      await useModel(post).update(row.id, { title: 'By Ada' })
      const [byAda] = await entries(row.id)
      expect(byAda!.userId).toBe('ada')
      expect(byAda).not.toHaveProperty('actorId')
    }
    finally {
      setModelRequestContext(undefined)
    }
  })

  it('redacts secret-looking keys inside JSON values, at any depth', () => {
    const settings = pgTable('blog_settings', { id: serial('id').primaryKey(), config: jsonb('config'), webhooks: jsonb('webhooks') })
    const changes = historyChanges(settings, undefined, {
      id: 1,
      config: { theme: 'dark', apiKey: 'k-123', smtp: { host: 'mail.example.com', password: 'hunter2', retries: 3, auth: [{ label: 'main', access_token: 't-1' }] }, emptySecret: null },
      webhooks: [{ url: 'https://example.com/hook', secret: 'whsec_1' }, 'plain'],
    })
    expect(changes['config']).toEqual([null, {
      theme: 'dark',
      apiKey: REDACTED,
      smtp: { host: 'mail.example.com', password: REDACTED, retries: 3, auth: [{ label: 'main', access_token: REDACTED }] },
      emptySecret: null,
    }])
    expect(changes['webhooks']).toEqual([null, [{ url: 'https://example.com/hook', secret: REDACTED }, 'plain']])
    expect(JSON.stringify(changes)).not.toMatch(/k-123|hunter2|t-1|whsec_1/)
    // An update shows that the value changed, with the secrets redacted on both sides.
    const update = historyChanges(settings, { id: 1, config: { apiKey: 'old' } }, { id: 1, config: { apiKey: 'new' } })
    expect(update).toEqual({ config: [{ apiKey: REDACTED }, { apiKey: REDACTED }] })
  })

  it('the admin history leaves out fields the admin does not show', async () => {
    const row = await useModel(post).as(ada).create({ title: 'Shown', slug: 'shown', body: 'A hidden body' })
    await useModel(post).as(ada).update(row.id, { body: 'Another hidden body' })
    const history = await entries(row.id)
    expect(history[0]!.changes).toHaveProperty('body')
    const merged = await mergeModelHistory(t.db as unknown as AdminDatabase, [], history, { model: 'posts', modelLabel: 'Post', objectRepr: 'Shown', fields: ['title', 'slug'] })
    expect(merged.map(e => e.actionFlag)).toEqual(['change', 'add'])
    expect(merged[1]!.changes).toEqual({ title: [null, 'Shown'], slug: [null, 'shown'] })
    expect([...merged[1]!.changeMessage!.fields!].sort()).toEqual(['slug', 'title'])
    // A change to hidden fields alone still shows that the object changed, not what.
    expect(merged[0]!.changes).toEqual({})
    expect(JSON.stringify(merged)).not.toContain('hidden body')
    // `useModel().history()` stays complete.
    expect(history[1]!.changes['body']).toEqual([null, 'A hidden body'])
  })

  it('the History entries admin model hides, from staff, the raw entries of a model whose admin excludes a recorded field', async () => {
    const staff = editor('ada', ['blog.view_category', 'knit.view_history'])
    const tables = async (actor: ModelActor): Promise<unknown> =>
      (await getModelMeta(knitHistory).policy!.scope!(policyContext(actor)) as { table: string[] }).table
    expect(adminShowsHistoryFields(untyped(adminEntry(category)))).toBe(true)
    expect(adminShowsHistoryFields(untyped(adminEntry(category, { exclude: ['description'] })))).toBe(false)
    registerAdminModel(category, { slug: 'history-test-categories' })
    expect(await tables(staff)).toContain('blog_category')
    registerAdminModel(category, { slug: 'history-test-categories', exclude: ['description'] })
    expect(await tables(staff)).not.toContain('blog_category')
  })

  it('the history of a deleted row is withheld from users a row-level policy limits to some rows', () => {
    const original = getModelMeta(post)
    // Posts have `change`/`delete` rules but everyone may read every post: nothing to withhold.
    expect(deletedRowHistoryHidden(post, ada)).toBe(false)
    expect(deletedRowHistoryHidden(category, ada)).toBe(false)
    try {
      defineModelMeta(post, { policy: { ...original.policy, scope: ctx => ({ authorId: ctx.user?.id }) } })
      expect(deletedRowHistoryHidden(post, ada)).toBe(true)
      expect(deletedRowHistoryHidden(post, root)).toBe(false)
      defineModelMeta(post, { policy: { ...original.policy, view: () => false } })
      expect(deletedRowHistoryHidden(post, ada)).toBe(true)
    }
    finally {
      defineModelMeta(post, { policy: original.policy })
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

  it('the headline is HTML-escaped: only the highlighting is markup', async () => {
    const row = await newPost({ title: 'Markup', body: 'Tom & Jerry <img src=x onerror=alert(1)> love "hosting" <b>bold</b> <script>alert(2)</script>' })
    const [hit] = await useModel(post).search('hosting', { where: { id: row.id }, headline: { field: 'body', options: 'MaxWords=200, MinWords=100' } })
    expect(hit!.headline).toBe('Tom &amp; Jerry &lt;img src=x onerror=alert(1)&gt; love &quot;<b>hosting</b>&quot; &lt;b&gt;bold&lt;/b&gt; &lt;script&gt;alert(2)&lt;/script&gt;')
    // No tag but the highlighting's own.
    expect(hit!.headline!.replace(/<\/?b>/g, '')).not.toMatch(/[<>]/)
    // The row itself is returned as stored.
    expect(hit!.body).toContain('<script>alert(2)</script>')
    // A word of the text that is also an entity name is still found and highlighted.
    const [amp] = await useModel(post).search('jerry', { where: { id: row.id }, headline: { field: 'body', options: 'MaxWords=5, MinWords=2' } })
    expect(amp!.headline).toContain('<b>Jerry</b>')
  })

  it('find and paginate with `search` break ties by primary key, so pages are stable', async () => {
    const ids: number[] = []
    for (let i = 0; i < 6; i++) ids.push((await newPost({ title: 'Stable paging', body: 'identical words', published: true })).id)
    // Rewriting the first rows moves them behind the others in the table: without a tie-break the
    // database returns equal ranks in that order.
    await t.db.update(post).set({ body: 'identical words' }).where(inArray(post.id, ids.slice(0, 3)))
    const posts = useModel(post)
    expect((await posts.find({ search: 'identical', orderBy: 'published' })).map(p => p.id)).toEqual(ids)
    const paged: number[] = []
    for (let page = 1; page <= 3; page++) paged.push(...(await posts.paginate({ search: 'identical', orderBy: 'published' }, { page, perPage: 2 })).items.map(p => p.id))
    expect(paged).toEqual(ids)
    // Without a search, pages are stable too.
    const plain: number[] = []
    for (let page = 1; page <= 3; page++) plain.push(...(await posts.paginate({ where: { title: 'Stable paging' }, orderBy: 'published' }, { page, perPage: 2 })).items.map(p => p.id))
    expect(plain).toEqual(ids)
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

  it('a search vector over a field the admin or a resource hides is not used: `?q=` falls back to searchFields', async () => {
    const titles = (info: IntrospectedModel, q: string) => t.db.select({ title: post.title }).from(post)
      .where(and(buildAdminWhere(info, { q }), notDeletedWhere(post)))
      .orderBy(...buildAdminOrderBy(info, undefined, { q }))
      .then(rows => rows.map(r => r.title))
    const everything = introspectTable(post)
    const noBody = introspectModel(untyped(adminEntry(post, { slug: 'posts-without-body', exclude: ['body'], searchFields: ['title'] })))
    expect(searchableVector(everything)).toBeDefined()
    expect(searchableVector(noBody)).toBeUndefined()
    // "hosting" is a word of one post's body, which this admin model does not show.
    expect(await titles(everything, 'hosting')).toEqual(['Deploying'])
    expect(await titles(noBody, 'hosting')).toEqual([])
    expect(await titles(noBody, 'Deploy')).toEqual(['Deploying'])

    const resource = (slug: string, fields: ('id' | 'title' | 'body')[]) =>
      resourceInfo(defineResource(post, { slug, fields, searchFields: ['title'] }) as unknown as ResourceDefinition)
    const full = resource('search-full', ['id', 'title', 'body'])
    const narrow = resource('search-titles', ['id', 'title'])
    expect(full.model.fullText).toBeDefined()
    expect(narrow.model.fullText).toBeUndefined()
    const found = (info: typeof full, q: string) => t.db.select({ title: post.title }).from(post)
      .where(and(resourceFilterWhere(info, { q }), notDeletedWhere(post)))
      .then(rows => rows.map(r => r.title))
    expect(await found(full, 'hosting')).toEqual(['Deploying'])
    expect(await found(narrow, 'hosting')).toEqual([])
    expect(await found(narrow, 'Deploy')).toEqual(['Deploying'])
  })
})
