/**
 * The CLI side of the dev bridge (`@knit-framework/core/dev-bridge`): when the dev server holds the
 * embedded PGlite database, migration commands ask it instead of failing with a lock error.
 */
import { existsSync, readFileSync } from 'node:fs'
import { DatabaseLockedError } from '@knit-framework/core/db'
import {
  DEV_BRIDGE_RECENT_ROUTES,
  DEV_BRIDGE_ROUTE,
  DEV_BRIDGE_TOKEN_HEADER,
  devBridgeFile,
  type DevBridgeInfo,
  type DevBridgeMigrateResult,
  type DevBridgeStatus,
} from '@knit-framework/core/dev-bridge'
import { applyMigrations, migrationStatus } from '@knit-framework/core/migrations'
import { authTablesExist, hasAdminUser } from '@knit-framework/core/setup'
import { closeProjectDatabase, openProjectDatabase } from './database'
import type { LoadedProject } from './project'
import { knitError } from '@knit-framework/core/errors'

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  }
  catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM'
  }
}

/** The running dev server's bridge, or `undefined` (no file, stale file). */
export function findDevBridge(project: { dataDir: string }): DevBridgeInfo | undefined {
  const file = devBridgeFile(project.dataDir)
  if (!existsSync(file)) return undefined
  try {
    const info = JSON.parse(readFileSync(file, 'utf8')) as DevBridgeInfo
    return info.url && info.token && alive(info.pid) ? info : undefined
  }
  catch {
    return undefined
  }
}

async function callBridge<T>(info: DevBridgeInfo, method: 'GET' | 'POST', route: string = DEV_BRIDGE_ROUTE): Promise<T> {
  let res: Response
  try {
    res = await fetch(new URL(route, info.url), { method, headers: { [DEV_BRIDGE_TOKEN_HEADER]: info.token }, signal: AbortSignal.timeout(10_000) })
  }
  catch (error) {
    throw knitError('KNIT_E2009', `The dev server at ${info.url} did not answer (${(error as Error).message}).`, { cause: error })
  }
  if (!res.ok) {
    const body = await res.text()
    throw knitError('KNIT_E2009', `The dev server answered ${res.status}: ${body.slice(0, 300)}`)
  }
  return await res.json() as T
}

/** Where a result came from, for messages. */
export type Via = 'database' | 'dev server'

/**
 * Runs `direct` with the database, or, when the dev server holds PGlite, `bridged` through it.
 * Without a reachable dev server, the original lock error stands.
 */
async function withDatabaseOrDevServer<T>(
  project: LoadedProject,
  direct: (db: Awaited<ReturnType<typeof openProjectDatabase>>['db']) => Promise<T>,
  bridged: (info: DevBridgeInfo) => Promise<T>,
): Promise<{ result: T, via: Via }> {
  let opened: Awaited<ReturnType<typeof openProjectDatabase>>
  try {
    opened = await openProjectDatabase(project)
  }
  catch (error) {
    const info = error instanceof DatabaseLockedError ? findDevBridge(project) : undefined
    if (!info) throw error
    return { result: await bridged(info), via: 'dev server' }
  }
  try {
    return { result: await direct(opened.db), via: 'database' }
  }
  finally {
    await closeProjectDatabase(opened.db)
  }
}

/** Migration status (and whether an admin exists), from the database or the running dev server. */
export function readMigrationState(project: LoadedProject): Promise<{ result: DevBridgeStatus, via: Via }> {
  return withDatabaseOrDevServer(
    project,
    async db => ({
      migrations: await migrationStatus(db, project.migrationsDir),
      hasAdminUser: (await authTablesExist(db)) ? await hasAdminUser(db) : null,
    }),
    info => callBridge<DevBridgeStatus>(info, 'GET'),
  )
}

/** Applies pending migrations directly, or through the running dev server. */
export function applyPendingMigrations(project: LoadedProject): Promise<{ result: DevBridgeMigrateResult, via: Via }> {
  return withDatabaseOrDevServer(
    project,
    async db => ({ applied: await applyMigrations(db, project.migrationsDir) }),
    info => callBridge<DevBridgeMigrateResult>(info, 'POST'),
  )
}

/**
 * What the running dev server did recently (errors, mail, task runs), or `undefined` when no dev
 * server runs for this project. Read over the dev bridge; the data only exists in that process.
 */
export async function readDevServerRecent<T>(project: { dataDir: string }, kind: keyof typeof DEV_BRIDGE_RECENT_ROUTES): Promise<T | undefined> {
  const info = findDevBridge(project)
  return info ? callBridge<T>(info, 'GET', DEV_BRIDGE_RECENT_ROUTES[kind]) : undefined
}
