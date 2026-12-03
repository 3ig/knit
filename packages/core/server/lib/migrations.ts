/**
 * Migration status + application, shared by Nitro (auto-migrate on start), the `manage` CLI and
 * the test helpers. Uses the same bookkeeping table and rules as `drizzle-kit migrate`
 * (`drizzle.__drizzle_migrations`), with one difference: a migration is pending when its own
 * journal timestamp is not recorded, so a migration older than the newest applied one (a merged
 * branch) is applied too instead of being skipped for good. Works on both backends (PGlite and node-postgres).
 *
 * Migrations come from a folder on disk (CLI, tests) or from any other `MigrationSource`: the
 * server reads them from its bundled assets, so a built `.output` doesn't need the source tree.
 * On Postgres, applying holds an advisory lock, so several instances starting at once (or the
 * server and `manage migrate`) apply each migration exactly once.
 */
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { sql, type SQL } from 'drizzle-orm'
import pg from 'pg'
import { drizzle as drizzleNodePg } from 'drizzle-orm/node-postgres'
import type { KnitDatabase } from './db'
import { knitError } from '../../shared/errors'
import { getLogger } from './logger'

/** @internal Name of the migrations bookkeeping table (drizzle-kit's). */
export const MIGRATIONS_TABLE = '__drizzle_migrations'
/** @internal Postgres schema that holds the bookkeeping table. */
export const MIGRATIONS_SCHEMA = 'drizzle'
/** `pg_advisory_lock(KEY_CLASS, KEY_ID)`: "KNIT" / 1. Held while migrations are applied on Postgres. */
const LOCK_CLASS = 0x4B4E4954
const LOCK_ID = 1

/** One migration and whether it has been applied, as listed by `migrationStatus`. */
export interface MigrationEntry {
  /** File name without extension, e.g. `0000_initial`. */
  name: string
  /** Generation timestamp (ms), as recorded in the journal. */
  when: number
  /** `true` when the database already has it. */
  applied: boolean
}

/** drizzle-kit's `meta/_journal.json`: the ordered list of migrations. */
export interface MigrationJournal {
  /** One entry per migration; `tag` is the SQL file name without `.sql`. */
  entries: { idx: number, when: number, tag: string, breakpoints?: boolean }[]
}

/** Where migrations are read from: drizzle-kit's `meta/_journal.json` plus one `<tag>.sql` per entry. */
export interface MigrationSource {
  /** Human-readable location, for error messages. */
  label: string
  /** The journal, or `undefined` when there are no migrations yet. */
  journal(): Promise<MigrationJournal | undefined>
  /** The SQL of one migration. */
  read(tag: string): Promise<string>
}

/** A migrations folder path, or any `MigrationSource`. */
export type MigrationsInput = string | MigrationSource

/** Migrations in a folder on disk (what `makemigrations` writes). */
export function directoryMigrations(migrationsDir: string): MigrationSource {
  return {
    label: migrationsDir,
    async journal() {
      return readJournal(migrationsDir)
    },
    async read(tag) {
      return readFileSync(join(migrationsDir, `${tag}.sql`), 'utf8')
    },
  }
}

function toSource(input: MigrationsInput): MigrationSource {
  return typeof input === 'string' ? directoryMigrations(input) : input
}

function readJournal(migrationsDir: string): MigrationJournal | undefined {
  const file = join(migrationsDir, 'meta', '_journal.json')
  if (!existsSync(file)) return undefined
  return JSON.parse(readFileSync(file, 'utf8')) as MigrationJournal
}

/** Reads `<migrationsDir>/<tag>.sql` split into statements. */
export function readMigrationSql(migrationsDir: string, name: string): { name: string, statements: string[] } {
  const journal = readJournal(migrationsDir)
  const entries = journal?.entries ?? []
  const entry = entries.find(e => e.tag === name)
    ?? entries.find(e => e.tag.startsWith(`${name}_`) || e.tag.split('_')[0] === name)
  if (!entry) {
    const known = entries.map(e => e.tag).join(', ') || 'none'
    throw knitError('KNIT_E1203', `Unknown migration "${name}". Known migrations: ${known}.`)
  }
  const sqlText = readFileSync(join(migrationsDir, `${entry.tag}.sql`), 'utf8')
  const statements = sqlText.split('--> statement-breakpoint').map(s => s.trim()).filter(Boolean)
  return { name: entry.tag, statements }
}

/** Minimal driver-independent surface used to apply migrations. */
interface Executor {
  execute(query: SQL): Promise<{ rows: unknown[] }>
  transaction<T>(run: (tx: Executor) => Promise<T>): Promise<T>
}

const migrationsTable = sql`${sql.identifier(MIGRATIONS_SCHEMA)}.${sql.identifier(MIGRATIONS_TABLE)}`

/**
 * The journal timestamps of the applied migrations (empty when none, or no bookkeeping table yet).
 * A migration is applied when its own timestamp is recorded, not when a newer one is: a migration
 * from a branch merged after a newer one was applied is still pending.
 */
async function appliedTimestamps(db: Executor): Promise<Set<number>> {
  const { rows: exists } = await db.execute(
    sql`select to_regclass(${`${MIGRATIONS_SCHEMA}.${MIGRATIONS_TABLE}`}) as table`,
  )
  if (!(exists[0] as { table: string | null } | undefined)?.table) return new Set()
  const { rows } = await db.execute(sql`select created_at from ${migrationsTable}`)
  return new Set((rows as { created_at: string | number | null }[]).filter(r => r.created_at !== null).map(r => Number(r.created_at)))
}

/** Every migration in the source, marked applied/pending. */
export async function migrationStatus<T extends Record<string, unknown>>(
  db: KnitDatabase<T>,
  migrations: MigrationsInput,
): Promise<MigrationEntry[]> {
  const journal = await toSource(migrations).journal()
  if (!journal) return []
  const applied = await appliedTimestamps(db as unknown as Executor)
  return journal.entries.map(e => ({ name: e.tag, when: e.when, applied: applied.has(e.when) }))
}

/**
 * Pending migrations run in journal order, in one transaction. Unlike drizzle's migrator, which
 * skips everything older than the newest applied migration, each migration is looked up by its own
 * timestamp, so one that arrives late (a merged branch) is applied too, with a warning.
 */
async function migrateWith(db: Executor, source: MigrationSource, journal: MigrationJournal): Promise<string[]> {
  await db.execute(sql`create schema if not exists ${sql.identifier(MIGRATIONS_SCHEMA)}`)
  await db.execute(sql`create table if not exists ${migrationsTable} (id serial primary key, hash text not null, created_at bigint)`)
  const applied = await appliedTimestamps(db)
  const pending = journal.entries.filter(e => !applied.has(e.when))
  if (!pending.length) return []
  const newest = Math.max(Number.NEGATIVE_INFINITY, ...applied)
  const late = pending.filter(e => e.when < newest)
  if (late.length) {
    getLogger('db').warn(`Applying ${late.length} migration(s) older than the newest applied one (${late.map(e => e.tag).join(', ')}): they were added after it, by a merged branch for example. They run now, in journal order; check that they still fit the schema.`)
  }
  const files = await Promise.all(pending.map(async (entry) => {
    try {
      return { entry, text: await source.read(entry.tag) }
    }
    catch (error) {
      throw knitError('KNIT_E1202', `Migration ${entry.tag}.sql is missing from ${source.label}.`, { cause: error })
    }
  }))
  await db.transaction(async (tx) => {
    for (const { entry, text } of files) {
      for (const statement of text.split('--> statement-breakpoint')) {
        if (statement.trim()) await tx.execute(sql.raw(statement))
      }
      const hash = createHash('sha256').update(text).digest('hex')
      await tx.execute(sql`insert into ${migrationsTable} ("hash", "created_at") values (${hash}, ${entry.when})`)
    }
  })
  return pending.map(e => e.tag)
}

/**
 * Applies pending migrations; returns the names that were applied. On Postgres it holds an
 * advisory lock for the duration, and re-reads the applied state once the lock is held, so
 * concurrent callers wait for each other instead of applying the same migration twice.
 *
 * @param migrations - A migrations folder (the one `makemigrations` writes), or a `MigrationSource`.
 * @example
 * ```ts
 * const applied = await applyMigrations(db, 'server/database/migrations')
 * console.log(applied.length ? `Applied ${applied.join(', ')}` : 'No migrations to apply.')
 * ```
 */
export async function applyMigrations<T extends Record<string, unknown>>(
  db: KnitDatabase<T>,
  migrations: MigrationsInput,
): Promise<string[]> {
  const source = toSource(migrations)
  const journal = await source.journal()
  if (!journal?.entries.length) return []
  // Cheap check first: nothing to do means no lock and no DDL.
  const applied = await appliedTimestamps(db as unknown as Executor)
  if (journal.entries.every(e => applied.has(e.when))) return []

  if (db.$backend === 'pglite') return migrateWith(db as unknown as Executor, source, journal)

  // An advisory lock belongs to one session, so it gets a connection of its own, opened on the
  // direct URL (DATABASE_DIRECT_URL): through a transaction pooler, the lock and the unlock could
  // land on different server sessions and the lock would never be released.
  const client = new pg.Client(db.$direct)
  await client.connect()
  try {
    await client.query('select pg_advisory_lock($1, $2)', [LOCK_CLASS, LOCK_ID])
    try {
      return await migrateWith(drizzleNodePg({ client }) as unknown as Executor, source, journal)
    }
    finally {
      await client.query('select pg_advisory_unlock($1, $2)', [LOCK_CLASS, LOCK_ID])
    }
  }
  finally {
    await client.end()
  }
}
