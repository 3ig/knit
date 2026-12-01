import { readFileSync } from 'node:fs'
import { DatabaseLockedError } from '@knit-framework/core/db'

/**
 * drizzle-kit opens PGlite in its own process, bypassing `createDatabase()`'s lock,
 * so check the lock file ourselves before handing over.
 */
export function assertDatabaseFree(project: { dataDir: string, databaseUrl?: string }): void {
  // A Postgres server handles concurrent clients; only PGlite needs the lock.
  if (project.databaseUrl) return
  const { dataDir } = project
  let pid: number
  try {
    pid = Number.parseInt(readFileSync(`${dataDir}.lock`, 'utf8'), 10)
  }
  catch {
    return
  }
  if (!Number.isInteger(pid) || pid === process.pid) return
  try {
    process.kill(pid, 0)
  }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EPERM') return
  }
  throw new DatabaseLockedError(dataDir, pid)
}
