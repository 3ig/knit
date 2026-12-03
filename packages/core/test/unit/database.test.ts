import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { eq, sql } from 'drizzle-orm'
import { join } from 'pathe'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { closeDatabase, createDatabase, DatabaseLockedError } from '../../server/lib/db'
import { readMigrationFiles } from 'drizzle-orm/migrator'
import { applyMigrations, directoryMigrations, migrationStatus, type MigrationSource } from '../../server/lib/migrations'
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

  it('applies from any source and records drizzle-kit compatible hashes', async () => {
    const dir = join(import.meta.dirname, '../../../../apps/web/server/database/migrations')
    const files = directoryMigrations(dir)
    // Like the server's bundled assets: same files, not read from the folder by path.
    const source: MigrationSource = { label: 'memory', journal: () => files.journal(), read: tag => files.read(tag) }
    const db = createDatabase({ dataDir: 'memory://', schema })
    try {
      const applied = await applyMigrations(db, source)
      expect(applied.length).toBeGreaterThan(3)
      expect(await applyMigrations(db, source)).toEqual([])
      const { rows } = await db.execute<{ hash: string }>(sql`select hash from drizzle.__drizzle_migrations order by created_at`)
      expect(rows.map(r => r.hash)).toEqual(readMigrationFiles({ migrationsFolder: dir }).map(m => m.hash))
    }
    finally {
      await closeDatabase(db)
    }
  })

  it('names a missing migration file', async () => {
    const files = directoryMigrations(join(import.meta.dirname, '../../../../apps/web/server/database/migrations'))
    const db = createDatabase({ dataDir: 'memory://', schema })
    try {
      await expect(applyMigrations(db, { label: 'the bundle', journal: () => files.journal(), read: async () => { throw new Error('gone') } }))
        .rejects.toThrow(/0000_initial\.sql is missing from the bundle/)
    }
    finally {
      await closeDatabase(db)
    }
  })

  it('applies a migration that arrives after a newer one was applied (a merged branch)', async () => {
    const sqlOf: Record<string, string> = {
      '0000_first': 'create table late_a (id int primary key)',
      '0001_branch': 'create table late_b (id int primary key)',
      '0002_main': 'create table late_c (id int primary key)',
    }
    const source = (tags: string[]): MigrationSource => ({
      label: 'memory',
      journal: async () => ({ entries: tags.map((tag, idx) => ({ idx, tag, when: 1000 + Number(tag.slice(0, 4)) })) }),
      read: async tag => sqlOf[tag]!,
    })
    const db = createDatabase({ dataDir: 'memory://', schema })
    try {
      // main had 0000 and 0002; the branch's 0001 (older timestamp) is merged afterwards.
      expect(await applyMigrations(db, source(['0000_first', '0002_main']))).toEqual(['0000_first', '0002_main'])
      const merged = source(['0000_first', '0001_branch', '0002_main'])
      expect((await migrationStatus(db, merged)).map(m => [m.name, m.applied])).toEqual([['0000_first', true], ['0001_branch', false], ['0002_main', true]])
      expect(await applyMigrations(db, merged)).toEqual(['0001_branch'])
      await db.execute(sql`select id from late_b`)
      expect(await applyMigrations(db, merged)).toEqual([])
      expect((await migrationStatus(db, merged)).every(m => m.applied)).toBe(true)
    }
    finally {
      await closeDatabase(db)
    }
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
