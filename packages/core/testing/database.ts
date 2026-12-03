/**
 * Test databases. Each call gets a fresh database with the project's migrations applied: an
 * in-memory PGlite, or, with `KNIT_TEST_DATABASE_URL`, a new database on that Postgres server.
 */
import { getTableName, is, sql } from 'drizzle-orm'
import { PgTable } from 'drizzle-orm/pg-core'
import { appPaths, resolveSettings } from '../kernel/settings'
import { closeDatabase, createDatabase, type KnitDatabase } from '../server/lib/db'
import { applyMigrations } from '../server/lib/migrations'
import { resolve } from 'pathe'
import { knitError } from '../shared/errors'
import { randomBytes } from 'node:crypto'
import pg from 'pg'

/** A test database returned by `createTestDatabase()`. */
export interface TestDatabase<TSchema extends Record<string, unknown>> {
  /** The Drizzle database, typed with the schema. */
  db: KnitDatabase<TSchema>
  /** Truncates every table in `schema` (fast reset between tests). */
  reset(): Promise<void>
  /** Closes the database; call it in `afterAll`. */
  close(): Promise<void>
}

/** Options for `createTestDatabase()`. */
export interface CreateTestDatabaseOptions<TSchema extends Record<string, unknown>> {
  /** Merged schema (tables + relations), e.g. `{ ...coreSchema, ...blogSchema }`. */
  schema: TSchema
  /** Migrations folder. Defaults to the project app's migrations (from package.json `knit`). */
  migrationsDir?: string
  /** Directory to resolve project settings from. Defaults to `process.cwd()`. */
  cwd?: string
}

function defaultMigrationsDir(cwd: string): string {
  const resolved = resolveSettings(cwd)
  if (!resolved) throw knitError('KNIT_E1106', `[knit:testing] No Knit project found above ${cwd}; pass migrationsDir.`)
  return appPaths(resolve(resolved.root, resolved.settings.app), resolved.settings).migrationsDir
}

/**
 * With `KNIT_TEST_DATABASE_URL`, creates a database of its own on that server (and returns how to
 * drop it), so tests never share rows and never touch the database the URL names.
 */
async function createServerDatabase(serverUrl: string): Promise<{ url: string, drop: () => Promise<void> }> {
  const name = `knit_test_${process.pid}_${randomBytes(6).toString('hex')}`
  const admin = async (statement: string): Promise<void> => {
    const client = new pg.Client({ connectionString: serverUrl })
    await client.connect()
    try {
      await client.query(statement)
    }
    finally {
      await client.end()
    }
  }
  await admin(`create database "${name}"`)
  const url = new URL(serverUrl)
  url.pathname = `/${name}`
  return { url: url.toString(), drop: () => admin(`drop database if exists "${name}" with (force)`) }
}

/**
 * Opens a fresh database and applies the project's migrations: an in-memory PGlite, or, when
 * `KNIT_TEST_DATABASE_URL` is set (`postgres://user:password@localhost:5432/postgres`), a new
 * database on that server, dropped by `close()`. Use the second in CI to run the same tests on the
 * Postgres you deploy to. Run `pnpm manage makemigrations` after a schema change before testing it.
 * @example
 * ```ts
 * const schema = { ...coreSchema, ...blogSchema }
 * let t: TestDatabase<typeof schema>
 * beforeAll(async () => { t = await createTestDatabase({ schema }) })
 * beforeEach(() => t.reset())
 * afterAll(() => t.close())
 * ```
 */
export async function createTestDatabase<TSchema extends Record<string, unknown>>(
  options: CreateTestDatabaseOptions<TSchema>,
): Promise<TestDatabase<TSchema>> {
  const serverUrl = process.env.KNIT_TEST_DATABASE_URL
  const server = serverUrl ? await createServerDatabase(serverUrl) : undefined
  let db: KnitDatabase<TSchema>
  try {
    db = server
      ? createDatabase({ dataDir: 'memory://', url: server.url, schema: options.schema, postgres: { poolMax: 4 } })
      : createDatabase({ dataDir: 'memory://', schema: options.schema })
    await applyMigrations(db, options.migrationsDir ?? defaultMigrationsDir(options.cwd ?? process.cwd()))
  }
  catch (error) {
    await server?.drop().catch(() => {})
    throw error
  }

  const tableNames = Object.values(options.schema)
    .filter((v): v is PgTable => is(v, PgTable))
    .map(t => `"${getTableName(t)}"`)

  return {
    db,
    async reset() {
      if (tableNames.length) await db.execute(sql.raw(`truncate ${tableNames.join(', ')} restart identity cascade`))
    },
    async close() {
      await closeDatabase(db)
      await server?.drop()
    },
  }
}
