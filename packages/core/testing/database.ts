/**
 * Test databases (Django: the test database `TestCase` creates for you).
 * Each call gets a fresh in-memory PGlite with the project's migrations applied.
 */
import { getTableName, is, sql } from 'drizzle-orm'
import { PgTable } from 'drizzle-orm/pg-core'
import { appPaths, resolveSettings } from '../kernel/settings'
import { closeDatabase, createDatabase, type FrameworkDatabase } from '../server/lib/db'
import { applyMigrations } from '../server/lib/migrations'
import { resolve } from 'pathe'

export interface TestDatabase<TSchema extends Record<string, unknown>> {
  db: FrameworkDatabase<TSchema>
  /** Truncates every table in `schema` (fast reset between tests). */
  reset(): Promise<void>
  close(): Promise<void>
}

export interface CreateTestDatabaseOptions<TSchema extends Record<string, unknown>> {
  /** Merged schema (tables + relations), e.g. `{ ...coreSchema, ...blogSchema }`. */
  schema: TSchema
  /** Migrations folder. Defaults to the project app's migrations (from package.json `framework`). */
  migrationsDir?: string
  /** Directory to resolve project settings from. Defaults to `process.cwd()`. */
  cwd?: string
}

function defaultMigrationsDir(cwd: string): string {
  const resolved = resolveSettings(cwd)
  if (!resolved) throw new Error(`[knit:testing] No Knit project found above ${cwd}; pass migrationsDir.`)
  return appPaths(resolve(resolved.root, resolved.settings.app), resolved.settings).migrationsDir
}

export async function createTestDatabase<TSchema extends Record<string, unknown>>(
  options: CreateTestDatabaseOptions<TSchema>,
): Promise<TestDatabase<TSchema>> {
  const db = createDatabase({ dataDir: 'memory://', schema: options.schema })
  await applyMigrations(db, options.migrationsDir ?? defaultMigrationsDir(options.cwd ?? process.cwd()))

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
    },
  }
}
