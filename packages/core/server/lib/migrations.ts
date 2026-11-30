/**
 * Migration status + application, shared by Nitro (auto-migrate in dev) and the CLI.
 * Uses the same bookkeeping table as `drizzle-kit migrate` (`drizzle.__drizzle_migrations`).
 * Works on both backends (PGlite and node-postgres).
 */
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { sql } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'
import { migrate as migrateNodePg } from 'drizzle-orm/node-postgres/migrator'
import type { PgliteDatabase } from 'drizzle-orm/pglite'
import { migrate as migratePglite } from 'drizzle-orm/pglite/migrator'
import type { MigrationConfig } from 'drizzle-orm/migrator'
import type { FrameworkDatabase } from './db'

export const MIGRATIONS_TABLE = '__drizzle_migrations'
export const MIGRATIONS_SCHEMA = 'drizzle'

export interface MigrationEntry {
  /** File name without extension, e.g. `0000_initial`. */
  name: string
  /** Generation timestamp (ms), as recorded in the journal. */
  when: number
  applied: boolean
}

interface Journal {
  entries: { idx: number, when: number, tag: string }[]
}

function readJournal(migrationsDir: string): Journal | undefined {
  const file = join(migrationsDir, 'meta', '_journal.json')
  if (!existsSync(file)) return undefined
  return JSON.parse(readFileSync(file, 'utf8')) as Journal
}

/** Reads `<migrationsDir>/<tag>.sql` split into statements (Django: `sqlmigrate`). */
export function readMigrationSql(migrationsDir: string, name: string): { name: string, statements: string[] } {
  const journal = readJournal(migrationsDir)
  const entries = journal?.entries ?? []
  const entry = entries.find(e => e.tag === name)
    ?? entries.find(e => e.tag.startsWith(`${name}_`) || e.tag.split('_')[0] === name)
  if (!entry) {
    const known = entries.map(e => e.tag).join(', ') || 'none'
    throw new Error(`Unknown migration "${name}". Known migrations: ${known}.`)
  }
  const sqlText = readFileSync(join(migrationsDir, `${entry.tag}.sql`), 'utf8')
  const statements = sqlText.split('--> statement-breakpoint').map(s => s.trim()).filter(Boolean)
  return { name: entry.tag, statements }
}

/** Every migration on disk, marked applied/pending (Django: `showmigrations`). */
export async function migrationStatus<T extends Record<string, unknown>>(
  db: FrameworkDatabase<T>,
  migrationsDir: string,
): Promise<MigrationEntry[]> {
  const journal = readJournal(migrationsDir)
  if (!journal) return []

  let lastApplied = Number.NEGATIVE_INFINITY
  const { rows: exists } = await db.execute<{ table: string | null }>(
    sql`select to_regclass(${`${MIGRATIONS_SCHEMA}.${MIGRATIONS_TABLE}`}) as table`,
  )
  if (exists[0]?.table) {
    const { rows } = await db.execute<{ last: string | number | null }>(
      sql.raw(`select max(created_at) as last from "${MIGRATIONS_SCHEMA}"."${MIGRATIONS_TABLE}"`),
    )
    if (rows[0]?.last !== null && rows[0]?.last !== undefined) lastApplied = Number(rows[0].last)
  }

  // Same rule drizzle's migrator uses: anything newer than the last applied timestamp is pending.
  return journal.entries.map(e => ({ name: e.tag, when: e.when, applied: e.when <= lastApplied }))
}

/** Applies pending migrations; returns the names that were applied. */
export async function applyMigrations<T extends Record<string, unknown>>(
  db: FrameworkDatabase<T>,
  migrationsDir: string,
): Promise<string[]> {
  const pending = (await migrationStatus(db, migrationsDir)).filter(m => !m.applied)
  if (!pending.length) return []
  const config: MigrationConfig = {
    migrationsFolder: migrationsDir,
    migrationsTable: MIGRATIONS_TABLE,
    migrationsSchema: MIGRATIONS_SCHEMA,
  }
  // Both migrators run `db.dialect.migrate()`; they differ only in the driver type they accept.
  if (db.$backend === 'pglite') await migratePglite(db as unknown as PgliteDatabase<T>, config)
  else await migrateNodePg(db as unknown as NodePgDatabase<T>, config)
  return pending.map(m => m.name)
}
