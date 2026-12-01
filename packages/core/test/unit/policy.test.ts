import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { post } from '../../../../layers/example-blog/server/database/schema'
import { NO_ACCESS } from '../../shared/auth'
import { defineModelMeta, DoesNotExistError, getModelMeta, isRowOwner, PermissionDeniedError, setModelDatabase, useModel, type ModelActor } from '../../server/lib/models'
import { user } from '../../server/database/schema'
import { createTestDatabase, type TestDatabase } from '../../testing'
import { schema } from './fixtures'

let t: TestDatabase<typeof schema>
const editor = (id: string, permissions: string[] = ['blog.view_post', 'blog.change_post', 'blog.delete_post']): ModelActor => ({ user: { id }, access: { isSuperuser: false, isStaff: true, permissions } })
const ada = editor('ada')
const bob = editor('bob')
const chief = editor('chief', ['blog.change_post', 'blog.change_any_post'])
const root: ModelActor = { user: { id: 'root' }, access: { isSuperuser: true, isStaff: true, permissions: [] } }
const anonymous: ModelActor = { user: null, access: NO_ACCESS }

const original = getModelMeta(post)
const basePolicy = {
  assignOwner: 'authorId' as const,
  change: [isRowOwner<typeof post>('authorId'), 'blog.change_any_post'] as const,
  delete: [isRowOwner<typeof post>('authorId'), 'blog.change_any_post'] as const,
}
const setPolicy = (policy: object): void => {
  defineModelMeta(post, { ...original, policy: policy as never })
}

beforeAll(async () => {
  t = await createTestDatabase({ schema })
  setModelDatabase(t.db)
  for (const id of ['ada', 'bob', 'chief', 'root']) await t.db.insert(user).values({ id, name: id, email: `${id}@example.com` })
  // The policy the example blog uses, set for this test.
  setPolicy(basePolicy)
})
afterAll(async () => {
  defineModelMeta(post, original)
  setModelDatabase(undefined)
  await t.close()
})

describe('row-level policy', () => {
  it('assigns the owner on create and lets the owner change and delete', async () => {
    const posts = useModel(post).as(ada)
    const mine = await posts.create({ title: 'Ada writes', slug: 'ada-writes' })
    expect(mine.authorId).toBe('ada')
    expect((await posts.update(mine.id, { title: 'Ada rewrites' })).title).toBe('Ada rewrites')
    expect(await posts.can('change', mine)).toBe(true)
    await posts.delete(mine.id)
  })

  it('refuses another editor, with a 403 and nothing written', async () => {
    const theirs = await useModel(post).as(ada).create({ title: 'Ada only', slug: 'ada-only' })
    const asBob = useModel(post).as(bob)
    await expect(asBob.update(theirs.id, { title: 'Hijacked' })).rejects.toBeInstanceOf(PermissionDeniedError)
    await expect(asBob.delete(theirs.id)).rejects.toMatchObject({ statusCode: 403 })
    expect(await asBob.can('change', theirs)).toBe(false)
    expect((await useModel(post).get(theirs.id)).title).toBe('Ada only')
  })

  it('lets a holder of the "any" permission, a superuser and plain useModel through', async () => {
    const theirs = await useModel(post).as(ada).create({ title: 'For everyone', slug: 'for-everyone' })
    await useModel(post).as(chief).update(theirs.id, { title: 'Edited by the chief' })
    await useModel(post).as(root).update(theirs.id, { title: 'Edited by root' })
    await useModel(post).update(theirs.id, { title: 'Edited by a task' })
    expect((await useModel(post).get(theirs.id)).title).toBe('Edited by a task')
  })

  it('refuses a bulk delete that includes a row the actor may not delete, all or nothing', async () => {
    const a = await useModel(post).as(ada).create({ title: 'Bulk one', slug: 'bulk-one' })
    const b = await useModel(post).as(bob).create({ title: 'Bulk two', slug: 'bulk-two' })
    await expect(useModel(post).as(ada).bulkDelete([a.id, b.id])).rejects.toBeInstanceOf(PermissionDeniedError)
    expect(await useModel(post).count({ id: [a.id, b.id] })).toBe(2)
    expect(await useModel(post).as(ada).bulkDelete([a.id])).toBe(1)
  })

  it('scopes reads: rows outside the scope are not found', async () => {
    setPolicy({ ...basePolicy, scope: (ctx: { user: { id: string } | null }) => ({ authorId: ctx.user?.id ?? '' }) })
    try {
      const own = await useModel(post).as(bob).create({ title: 'Bob scoped', slug: 'bob-scoped' })
      const asAda = useModel(post).as(ada)
      expect((await asAda.find()).every(p => p.authorId === 'ada')).toBe(true)
      expect(await asAda.count({ id: own.id })).toBe(0)
      await expect(asAda.get(own.id)).rejects.toBeInstanceOf(DoesNotExistError)
      await expect(asAda.update(own.id, { title: 'x' })).rejects.toBeInstanceOf(DoesNotExistError)
      expect(await useModel(post).as(anonymous).count()).toBe(0)
      expect(await useModel(post).as(root).count()).toBeGreaterThan(0)
    }
    finally {
      setPolicy(basePolicy)
    }
  })
})

describe('model broadcasts under a policy', () => {
  it('reach only subscribers who may see the row', async () => {
    const { configureRealtime, closeRealtime, publishWithContext } = await import('../../server/lib/realtime/broker')
    const { broadcastAllowed } = await import('../../server/lib/realtime/model')
    await configureRealtime({ backend: 'memory' })
    setPolicy({ ...basePolicy, scope: (ctx: { user: { id: string } | null }) => ({ authorId: ctx.user?.id ?? '' }) })
    try {
      const row = await useModel(post).as(ada).create({ title: 'Broadcast me', slug: 'broadcast-me' })
      const message = await publishWithContext('posts', 'created', { id: row.id }, { table: post, row, event: 'created' })
      expect(await broadcastAllowed(message.id, ada)).toBe(true)
      expect(await broadcastAllowed(message.id, bob)).toBe(false)
      expect(await broadcastAllowed(message.id, anonymous)).toBe(false)
      expect(await broadcastAllowed(message.id, root)).toBe(true)
      // A message without a row in this process (another instance) is left to the channel's rules.
      expect(await broadcastAllowed('unknown-id', bob)).toBe(true)
    }
    finally {
      setPolicy(basePolicy)
      await closeRealtime()
    }
  })
})

describe('admin handlers under a policy', () => {
  it('every /api/_admin/[model] handler applies the row-level policy, or is a known exception', async () => {
    const { readdirSync, readFileSync } = await import('node:fs')
    const { join, relative } = await import('node:path')
    const root = join(import.meta.dirname, '../../server/api/_admin/[model]')
    const files = readdirSync(root, { recursive: true, encoding: 'utf8' }).filter(f => f.endsWith('.ts')).map(f => relative(root, join(root, f)))
    // Field metadata and payload validation: neither reads nor writes a row.
    const exceptions = new Set(['_meta.get.ts', '_validate_related.post.ts'])
    const helpers = /\b(adminObjects|adminScope|adminRowAccess|assertAdminRowAllowed)\(/
    const unguarded = files.filter(f => !exceptions.has(f) && !helpers.test(readFileSync(join(root, f), 'utf8')))
    expect(files.length).toBeGreaterThan(10)
    expect(unguarded).toEqual([])
  })
})

describe('policy fixes', () => {
  it('treats an undefined scope value as "no rows", not "no filter"', async () => {
    setPolicy({ ...basePolicy, scope: (ctx: { user: { id: string } | null }) => ({ authorId: ctx.user?.id }) })
    try {
      await useModel(post).as(ada).create({ title: 'Scoped for Ada', slug: 'scoped-for-ada' })
      expect(await useModel(post).as(anonymous).count()).toBe(0)
      expect(await useModel(post).as(anonymous).find()).toEqual([])
    }
    finally {
      setPolicy(basePolicy)
    }
  })

  it('gives a change rule the incoming values', async () => {
    setPolicy({ ...basePolicy, change: (ctx: { values?: { published?: boolean } }) => ctx.values?.published !== true })
    try {
      const draft = await useModel(post).as(ada).create({ title: 'Not yet', slug: 'not-yet' })
      await expect(useModel(post).as(ada).update(draft.id, { published: true, body: 'x' })).rejects.toBeInstanceOf(PermissionDeniedError)
      expect((await useModel(post).as(ada).update(draft.id, { title: 'Still a draft' })).title).toBe('Still a draft')
    }
    finally {
      setPolicy(basePolicy)
    }
  })

  it('refuses giving a row to someone else unless the change rule allows it afterwards', async () => {
    const mine = await useModel(post).as(ada).create({ title: 'Ada keeps this', slug: 'ada-keeps-this' })
    await expect(useModel(post).as(ada).update(mine.id, { authorId: 'bob' })).rejects.toBeInstanceOf(PermissionDeniedError)
    await expect(useModel(post).as(ada).create({ title: 'For Bob', slug: 'for-bob', authorId: 'bob' })).rejects.toBeInstanceOf(PermissionDeniedError)
    // The chief may change any post, so may hand one over.
    expect((await useModel(post).as(chief).update(mine.id, { authorId: 'bob' })).authorId).toBe('bob')
  })

  it('refuses a write that moves a row out of the actor\'s scope', async () => {
    setPolicy({ ...basePolicy, change: undefined, scope: (ctx: { user: { id: string } | null }) => ({ authorId: ctx.user?.id }) })
    try {
      const own = await useModel(post).as(ada).create({ title: 'Ada scoped', slug: 'ada-scoped' })
      // Not the owner field rule (change is open here): the scope check after the write.
      setPolicy({ ...basePolicy, assignOwner: undefined, change: undefined, scope: (ctx: { user: { id: string } | null }) => ({ authorId: ctx.user?.id }) })
      await expect(useModel(post).as(ada).update(own.id, { authorId: 'bob' })).rejects.toBeInstanceOf(PermissionDeniedError)
      expect((await useModel(post).get(own.id)).authorId).toBe('ada')
    }
    finally {
      setPolicy(basePolicy)
    }
  })

  it('applies the view rule to exists', async () => {
    const hidden = await useModel(post).as(bob).create({ title: 'Hidden from Ada', slug: 'hidden-from-ada' })
    setPolicy({ ...basePolicy, view: (ctx: { user: { id: string } | null, row?: { authorId: string | null } }) => ctx.row?.authorId === ctx.user?.id })
    try {
      expect(await useModel(post).as(ada).exists({ id: hidden.id })).toBe(false)
      expect(await useModel(post).as(bob).exists({ id: hidden.id })).toBe(true)
    }
    finally {
      setPolicy(basePolicy)
    }
  })

  it('lets validators and receivers query inside the write (no second connection)', async () => {
    const original2 = getModelMeta(post)
    defineModelMeta(post, {
      validators: {
        // Without a db, useModel joins the write's transaction (on PGlite, a second connection would never get the lock).
        slug: [async value => ((await useModel(post).exists({ slug: value as string })) ? 'taken' : undefined)],
      },
    })
    try {
      await useModel(post).create({ title: 'Unique slug', slug: 'unique-slug' })
      await expect(useModel(post).create({ title: 'Same slug', slug: 'unique-slug' })).rejects.toMatchObject({ issues: [{ path: 'slug', message: 'taken' }] })
    }
    finally {
      defineModelMeta(post, { validators: original2.validators })
    }
  }, 10_000)
})
