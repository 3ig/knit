/**
 * The dev bridge: while `pnpm dev` holds the embedded PGlite database (one process at a time), the
 * `manage` CLI asks the dev server instead of failing. The dev server writes `<dataDir>.dev.json`
 * (`DevBridgeInfo`) when it starts listening; requests carry its random token.
 */
import type { MigrationEntry } from '../server/lib/migrations'

export const DEV_BRIDGE_ROUTE = '/api/_framework/dev/migrations'
export const DEV_BRIDGE_TOKEN_HEADER = 'x-knit-dev-token'

/** `<dataDir>.dev.json`, next to PGlite's `<dataDir>.lock`. */
export function devBridgeFile(dataDir: string): string {
  return `${dataDir}.dev.json`
}

export interface DevBridgeInfo {
  url: string
  token: string
  pid: number
}

/** `GET` the route: migration state as the dev server sees it. */
export interface DevBridgeStatus {
  migrations: MigrationEntry[]
  /** `null` while the auth tables don't exist yet. */
  hasAdminUser: boolean | null
}

/** `POST` the route: applies pending migrations. */
export interface DevBridgeMigrateResult {
  applied: string[]
}
