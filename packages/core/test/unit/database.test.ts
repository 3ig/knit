import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { eq } from 'drizzle-orm'
import { join } from 'pathe'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { closeDatabase, createDatabase, DatabaseLockedError } from '../../server/lib/db'
import { applyMigrations, migrationStatus } from '../../server/lib/migrations'
import { computeSetupState, hasAdminUser } from '../../server/lib/setup'
import { createTestDatabase, defineFactory, type TestDatabase } from '../../testing'
import { blogSchema, coreSchema, schema } from './fixtures'

let t: TestDatabase<typeof schema>

beforeAll(async () => {
  t = await createTestDatabase({ schema })
})
afterAll(async () => {
  await t.close()
})

describe('migrations', () => {
  it('createTestDatabase applies every project migration', async () => {
    const status = await migrationStatus(t.db, join(import.meta.dirname, '../../../../apps/web/server/database/migrations'))
    expect(status.length).toBeGreaterThan(0)
    expect(status.every(m => m.applied)).toBe(true)
  })

  it('applyMigrations is a no-op when up to date', async () => {
    expect(await applyMigrations(t.db, join(import.meta.dirname, '../../../../apps/web/server/database/migrations'))).toEqual([])
  })

  it('reports everything pending on an empty database', async () => {
    const empty = createDatabase({ dataDir: 'memory://', schema })
    const status = await migrationStatus(empty, join(import.meta.dirname, '../../../../apps/web/server/database/migrations'))
    expect(status.some(m => !m.applied)).toBe(true)
    await closeDatabase(empty)
  })
})

describe('factories + reset', () => {
  const categoryFactory = defineFactory(blogSchema.category, n => ({ name: `Category ${n}`, slug: `category-${n}` }))
  const postFactory = defineFactory(blogSchema.post, n => ({ title: `Post ${n}`, slug: `post-${n}` }))

  it('creates typed rows with relations', async () => {
    const category = await categoryFactory.create(t.db)
    const posts = await postFactory.createMany(t.db, 3, { categoryId: category.id, published: true })
    expect(posts).toHaveLength(3)
    const loaded = await t.db.query.post.findMany({ with: { category: true } })
    expect(loaded.every(p => p.category?.slug === category.slug)).toBe(true)
  })

  it('reset() truncates every table', async () => {
    await t.reset()
    expect(await t.db.select().from(blogSchema.post)).toEqual([])
  })
})

describe('first-run setup state', () => {
  it('needs-migrations on a blank database', async () => {
    const blank = createDatabase({ dataDir: 'memory://', schema })
    expect(await computeSetupState(blank, true)).toBe('needs-migrations')
    await closeDatabase(blank)
  })

  it('needs-admin / disabled until an admin exists, then ready', async () => {
    await t.reset()
    expect(await computeSetupState(t.db, true)).toBe('needs-admin')
    expect(await computeSetupState(t.db, false)).toBe('disabled')
    await t.db.insert(coreSchema.user).values({ id: 'u1', name: 'A', email: 'a@example.com', role: 'user' })
    expect(await hasAdminUser(t.db)).toBe(false)
    await t.db.update(coreSchema.user).set({ role: 'user,admin' }).where(eq(coreSchema.user.id, 'u1'))
    expect(await hasAdminUser(t.db)).toBe(true)
    expect(await computeSetupState(t.db, true)).toBe('ready')
  })
})

describe('PGlite process lock', () => {
  it('refuses a data dir held by another live process', () => {
    const dir = join(mkdtempSync(join(tmpdir(), 'knit-lock-')), 'pglite')
    writeFileSync(`${dir}.lock`, String(process.ppid))
    expect(() => createDatabase({ dataDir: dir, schema })).toThrow(DatabaseLockedError)
  })

  it('takes over a stale lock from a dead process', async () => {
    const dir = join(mkdtempSync(join(tmpdir(), 'knit-lock-')), 'pglite')
    writeFileSync(`${dir}.lock`, '2147483646')
    const db = createDatabase({ dataDir: dir, schema })
    await closeDatabase(db)
  })
})
