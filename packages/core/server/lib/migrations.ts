/**
 * Migration status + application, shared by Nitro (auto-migrate in dev) and the CLI.
 * Uses the same bookkeeping table as `drizzle-kit migrate` (`drizzle.__drizzle_migrations`).
 */
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { sql } from 'drizzle-orm'
import { migrate } from 'drizzle-orm/pglite/migrator'
import type { PgliteDatabase } from 'drizzle-orm/pglite'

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

/** Every migration on disk, marked applied/pending (Django: `showmigrations`). */
export async function migrationStatus<T extends Record<string, unknown>>(
  db: PgliteDatabase<T>,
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
  db: PgliteDatabase<T>,
  migrationsDir: string,
): Promise<string[]> {
  const pending = (await migrationStatus(db, migrationsDir)).filter(m => !m.applied)
  if (!pending.length) return []
  await migrate(db, {
    migrationsFolder: migrationsDir,
    migrationsTable: MIGRATIONS_TABLE,
    migrationsSchema: MIGRATIONS_SCHEMA,
  })
  return pending.map(m => m.name)
}
