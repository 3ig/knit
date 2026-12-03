/**
 * Framework-agnostic database factory. Used by Nitro (`useDB()`) and by the `manage` CLI,
 * so both talk to the same database with the same merged schema.
 *
 * Backends:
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
import { KnitError, knitError } from '../../shared/errors'
import { telemetryEnabled, withSpan } from './telemetry'

/**
 * Wraps `target.query` so each query is a span (when telemetry is on: one boolean check otherwise).
 * The statement text is recorded without its parameters.
 */
function traceQueries(target: { query: (...args: never[]) => unknown }): void {
  const original = target.query.bind(target) as (...args: unknown[]) => unknown
  const traced = (...args: unknown[]): unknown => {
    // pg's callback form returns nothing to wait for: leave it alone.
    if (!telemetryEnabled() || typeof args.at(-1) === 'function') return original(...args)
    const first = args[0]
    const text = typeof first === 'string' ? first : (first as { text?: string } | undefined)?.text ?? ''
    const operation = /^\s*(\w+)/.exec(text)?.[1]?.toUpperCase() ?? 'QUERY'
    return withSpan(`db ${operation}`, { 'db.system.name': 'postgresql', 'db.operation.name': operation, 'db.query.text': text.length > 2000 ? `${text.slice(0, 2000)}…` : text }, () => original(...args), { kind: 'client' })
  }
  ;(target as { query: unknown }).query = traced
}

export { DEFAULT_DATA_DIR } from '../../kernel/constants'

/** Which driver a database runs on: embedded PGlite or a Postgres server. */
export type DatabaseBackend = 'pglite' | 'postgres'

/**
 * Query-result shape shared by both drivers: PGlite's `Results` and node-postgres' `QueryResult`
 * both expose `rows`, so `db.execute<T>(sql).rows` is typed identically on either backend.
 */
export interface KnitQueryResult<TRow> {
  /** The returned rows. */
  rows: TRow[]
}

/** @internal Drizzle query-result type parameter that makes `execute()` return `KnitQueryResult`. */
export interface KnitQueryResultHKT extends PgQueryResultHKT {
  type: KnitQueryResult<Assume<this['row'], Record<string, unknown>>>
}

/** Driver-specific handle, discriminated by `$backend`. */
export type KnitClient
  = | { $backend: 'pglite', $client: PGlite }
    | {
      $backend: 'postgres'
      $client: pg.Pool
      /** How to open a session of its own (migrations' advisory lock): `DATABASE_DIRECT_URL` when set, else the pool's URL. */
      $direct: pg.ClientConfig
    }

/** Connection settings for Postgres (`runtimeConfig.knit.database`). */
export interface PostgresOptions {
  /** Most connections in the pool (default 10). */
  poolMax?: number
  /** Seconds an idle connection stays open; 0 keeps it (default 10). */
  idleTimeout?: number
  /** Milliseconds before a query is cancelled; 0 means no limit (default). */
  statementTimeout?: number
  /** `require` (verify the certificate), `no-verify`, or `''` (as the URL's sslmode says). */
  ssl?: '' | 'require' | 'no-verify'
  /**
   * A direct, non-pooled URL to the same database, for work that needs a session of its own
   * (the migration lock). Set it when `url` goes through a transaction pooler.
   */
  directUrl?: string
}

/** @internal node-postgres settings for `url` with `options` applied. */
export function postgresClientConfig(url: string, options: PostgresOptions = {}): pg.ClientConfig {
  return {
    connectionString: url,
    application_name: 'knit',
    ...(options.statementTimeout ? { statement_timeout: options.statementTimeout } : {}),
    ...(options.ssl === 'require' ? { ssl: { rejectUnauthorized: true } } : {}),
    ...(options.ssl === 'no-verify' ? { ssl: { rejectUnauthorized: false } } : {}),
  }
}

/** The pg-core Drizzle database, independent of the driver behind it. */
export type KnitDatabase<TSchema extends Record<string, unknown>>
  = PgDatabase<KnitQueryResultHKT, TSchema> & KnitClient

/** Options for `createDatabase`. */
export interface CreateDatabaseOptions<TSchema extends Record<string, unknown>> {
  /** Directory for PGlite's on-disk storage. Use `memory://` for an in-memory database. */
  dataDir: string
  /**
   * `postgres://…` connection string. When set, node-postgres is used instead of PGlite and
   * `dataDir` is ignored. Typically `process.env.DATABASE_URL` (see `resolveDatabaseUrl`).
   */
  url?: string
  /** Pool size, timeouts, TLS and the direct URL (Postgres only). */
  postgres?: PostgresOptions
  /** The merged Drizzle schema (every layer's tables), used for relational queries. */
  schema: TSchema
  /**
   * Logs every SQL statement with Drizzle's logger.
   * @default false
   */
  logger?: boolean
}

/**
 * Thrown when another live process holds the PGlite data directory (error `KNIT_E1201`). PGlite
 * is single-process: stop the dev server or the other `manage` command and retry.
 */
export class DatabaseLockedError extends KnitError {
  constructor(
    readonly dataDir: string,
    readonly pid: number,
  ) {
    super(
      'KNIT_E1201',
      `PGlite database at "${dataDir}" is in use by process ${pid}. `
      + 'PGlite is single-process: stop the dev server (or other `manage` command) and retry.',
    )
    this.name = 'DatabaseLockedError'
  }
}

const POSTGRES_URL_RE = /^postgres(?:ql)?:\/\//i

/** @internal True for `postgres://` / `postgresql://` URLs. */
export function isPostgresUrl(url: string | undefined): boolean {
  return Boolean(url && POSTGRES_URL_RE.test(url))
}

/**
 * @internal
 * The Postgres URL to use, or `undefined` for PGlite. Reads `DATABASE_URL`; any other scheme
 * is rejected loudly rather than silently falling back to PGlite.
 */
export function resolveDatabaseUrl(env: Record<string, string | undefined> = process.env): string | undefined {
  const url = env['DATABASE_URL']?.trim()
  if (!url) return undefined
  if (!isPostgresUrl(url)) {
    throw knitError('KNIT_E1001', `DATABASE_URL must start with postgres:// or postgresql:// (got "${url.split(':')[0]}:…").`)
  }
  return url
}

/** @internal Host/database part of a connection string with the password stripped, for log lines. */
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

/**
 * Opens a Drizzle database on Postgres (when `url` is set) or on PGlite in `dataDir`. A PGlite
 * directory is guarded by a lock file, so a second process gets `DatabaseLockedError`. On the
 * server use `useDB()` instead; this is for scripts and tools outside Nitro.
 *
 * @example
 * ```ts
 * import * as schema from './server/database/schema'
 * const db = createDatabase({ dataDir: '.data/db', url: resolveDatabaseUrl(), schema })
 * try {
 *   const posts = await db.select().from(schema.post)
 * }
 * finally {
 *   await closeDatabase(db)
 * }
 * ```
 */
export function createDatabase<TSchema extends Record<string, unknown>>(
  options: CreateDatabaseOptions<TSchema>,
): KnitDatabase<TSchema> {
  const logger = options.logger ?? false

  if (options.url) {
    if (!isPostgresUrl(options.url)) throw knitError('KNIT_E1001', 'Database url must start with postgres:// or postgresql://.')
    const settings = options.postgres ?? {}
    const client = new pg.Pool({
      ...postgresClientConfig(options.url, settings),
      max: settings.poolMax ?? 10,
      idleTimeoutMillis: (settings.idleTimeout ?? 10) * 1000,
    })
    traceQueries(client as unknown as { query: (...args: never[]) => unknown })
    // Transactions run on a client checked out of the pool: trace those too.
    client.on('connect', pooled => traceQueries(pooled as unknown as { query: (...args: never[]) => unknown }))
    const db = drizzleNodePg({ client, schema: options.schema, logger })
    const $direct = postgresClientConfig(settings.directUrl || options.url, settings)
    // Both drivers subclass PgDatabase; only the query-result HKT differs (see KnitQueryResultHKT).
    return Object.assign(db, { $backend: 'postgres' as const, $direct }) as unknown as KnitDatabase<TSchema>
  }

  if (!options.dataDir.includes('://')) {
    try {
      acquireLock(options.dataDir)
      mkdirSync(options.dataDir, { recursive: true })
    }
    catch (error) {
      const code = (error as NodeJS.ErrnoException).code
      if (code !== 'EACCES' && code !== 'EROFS' && code !== 'EPERM' && code !== 'ENOENT') throw error
      // Serverless hosts and read-only containers have no writable disk for PGlite.
      throw knitError(
        'KNIT_E1213',
        `The embedded database can't write to "${options.dataDir}" (${code}). On a host without a persistent, writable disk `
        + '(serverless functions, read-only containers), set DATABASE_URL to a Postgres server; otherwise point NUXT_KNIT_DATA_DIR at a writable volume.',
        { cause: error },
      )
    }
  }
  const client = new PGlite(options.dataDir)
  traceQueries(client as unknown as { query: (...args: never[]) => unknown })
  const db = drizzlePglite({ client, schema: options.schema, logger })
  return Object.assign(db, { $backend: 'pglite' as const }) as unknown as KnitDatabase<TSchema>
}

/** Closes the underlying client (PGlite flush + close, or the pg pool). Safe to call twice. */
export async function closeDatabase(db: KnitClient): Promise<void> {
  if (db.$backend === 'pglite') {
    if (!db.$client.closed) await db.$client.close()
    return
  }
  if (!db.$client.ended) await db.$client.end()
}
