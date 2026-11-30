/**
 * Framework-agnostic database factory. Used by Nitro (`useDB()`) and by the `manage` CLI,
 * so both talk to the same PGlite data directory with the same merged schema.
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { drizzle, type PgliteDatabase } from 'drizzle-orm/pglite'

export { DEFAULT_DATA_DIR } from '../../kernel/constants'

export type FrameworkDatabase<TSchema extends Record<string, unknown>> = PgliteDatabase<TSchema> & {
  $client: PGlite
}

export interface CreateDatabaseOptions<TSchema extends Record<string, unknown>> {
  /** Directory for PGlite's on-disk storage. Use `memory://` for an in-memory database. */
  dataDir: string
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
  if (!options.dataDir.includes('://')) {
    acquireLock(options.dataDir)
    mkdirSync(options.dataDir, { recursive: true })
  }
  const client = new PGlite(options.dataDir)
  return drizzle({ client, schema: options.schema, logger: options.logger ?? false })
}
