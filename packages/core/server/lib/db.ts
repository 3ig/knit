/**
 * Framework-agnostic database factory. Used by Nitro (`useDB()`) and by the `manage` CLI,
 * so both talk to the same database with the same merged schema.
 *
 * Backends (Django: `DATABASES['default']['ENGINE']`):
 * - **PGlite** (default): embedded Postgres in `dataDir`. Single-process, guarded by a lock file.
 * - **Postgres** via node-postgres when a `postgres://` / `postgresql://` URL is given
 *   (`DATABASE_URL`). No lock: a real server handles concurrent clients.
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import type { Assume } from 'drizzle-orm'
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core'
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite'
import { drizzle as drizzleNodePg } from 'drizzle-orm/node-postgres'
import pg from 'pg'

export { DEFAULT_DATA_DIR } from '../../kernel/constants'

export type DatabaseBackend = 'pglite' | 'postgres'

/**
 * Query-result shape shared by both drivers: PGlite's `Results` and node-postgres' `QueryResult`
 * both expose `rows`, so `db.execute<T>(sql).rows` is typed identically on either backend.
 */
export interface FrameworkQueryResult<TRow> {
  rows: TRow[]
}

export interface FrameworkQueryResultHKT extends PgQueryResultHKT {
  type: FrameworkQueryResult<Assume<this['row'], Record<string, unknown>>>
}

/** Driver-specific handle, discriminated by `$backend`. */
export type FrameworkClient =
  | { $backend: 'pglite', $client: PGlite }
  | { $backend: 'postgres', $client: pg.Pool }

/** The pg-core Drizzle database, independent of the driver behind it. */
export type FrameworkDatabase<TSchema extends Record<string, unknown>> =
  PgDatabase<FrameworkQueryResultHKT, TSchema> & FrameworkClient

export interface CreateDatabaseOptions<TSchema extends Record<string, unknown>> {
  /** Directory for PGlite's on-disk storage. Use `memory://` for an in-memory database. */
  dataDir: string
  /**
   * `postgres://…` connection string. When set, node-postgres is used instead of PGlite and
   * `dataDir` is ignored. Typically `process.env.DATABASE_URL` (see `resolveDatabaseUrl`).
   */
  url?: string
  schema: TSchema
  logger?: boolean
}

export class DatabaseLockedError extends Error {
  constructor(
    readonly dataDir: string,
    readonly pid: number,
  ) {
    super(
      `PGlite database at "${dataDir}" is in use by process ${pid}. ` +
        'PGlite is single-process: stop the dev server (or other `manage` command) and retry.',
    )
    this.name = 'DatabaseLockedError'
  }
}

const POSTGRES_URL_RE = /^postgres(?:ql)?:\/\//i

/** True for `postgres://` / `postgresql://` URLs. */
export function isPostgresUrl(url: string | undefined): boolean {
  return Boolean(url && POSTGRES_URL_RE.test(url))
}

/**
 * The Postgres URL to use, or `undefined` for PGlite. Reads `DATABASE_URL`; any other scheme
 * is rejected loudly rather than silently falling back to PGlite.
 */
export function resolveDatabaseUrl(env: Record<string, string | undefined> = process.env): string | undefined {
  const url = env['DATABASE_URL']?.trim()
  if (!url) return undefined
  if (!isPostgresUrl(url)) {
    throw new Error(`DATABASE_URL must start with postgres:// or postgresql:// (got "${url.split(':')[0]}:…").`)
  }
  return url
}

/** Host/database part of a connection string with the password stripped, for log lines. */
export function describeDatabaseUrl(url: string): string {
  try {
    const parsed = new URL(url)
    return `postgres ${parsed.hostname}${parsed.port ? `:${parsed.port}` : ''}${parsed.pathname}`
  }
  catch {
    return 'postgres'
  }
}

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  }
  catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM'
  }
}

/**
 * Cross-process guard: PGlite has no file locking, and two processes writing the same
 * data directory corrupts it. Same-process re-acquisition (e.g. Nitro dev reloads) is allowed.
 */
function acquireLock(dataDir: string): void {
  const lockFile = `${dataDir}.lock`
  try {
    const holder = Number.parseInt(readFileSync(lockFile, 'utf8'), 10)
    if (Number.isInteger(holder) && holder !== process.pid && isAlive(holder)) {
      throw new DatabaseLockedError(dataDir, holder)
    }
  }
  catch (error) {
    if (error instanceof DatabaseLockedError) throw error
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }
  mkdirSync(dirname(lockFile), { recursive: true })
  writeFileSync(lockFile, String(process.pid))
  process.once('exit', () => {
    try {
      if (readFileSync(lockFile, 'utf8') === String(process.pid)) rmSync(lockFile)
    }
    catch {
      // Lock already removed; nothing to release.
    }
  })
}

export function createDatabase<TSchema extends Record<string, unknown>>(
  options: CreateDatabaseOptions<TSchema>,
): FrameworkDatabase<TSchema> {
  const logger = options.logger ?? false

  if (options.url) {
    if (!isPostgresUrl(options.url)) throw new Error('Database url must start with postgres:// or postgresql://.')
    const client = new pg.Pool({ connectionString: options.url })
    const db = drizzleNodePg({ client, schema: options.schema, logger })
    // Both drivers subclass PgDatabase; only the query-result HKT differs (see FrameworkQueryResultHKT).
    return Object.assign(db, { $backend: 'postgres' as const }) as unknown as FrameworkDatabase<TSchema>
  }

  if (!options.dataDir.includes('://')) {
    acquireLock(options.dataDir)
    mkdirSync(options.dataDir, { recursive: true })
  }
  const client = new PGlite(options.dataDir)
  const db = drizzlePglite({ client, schema: options.schema, logger })
  return Object.assign(db, { $backend: 'pglite' as const }) as unknown as FrameworkDatabase<TSchema>
}

/** Closes the underlying client (PGlite flush + close, or the pg pool). Safe to call twice. */
export async function closeDatabase(db: FrameworkClient): Promise<void> {
  if (db.$backend === 'pglite') {
    if (!db.$client.closed) await db.$client.close()
    return
  }
  if (!db.$client.ended) await db.$client.end()
}
