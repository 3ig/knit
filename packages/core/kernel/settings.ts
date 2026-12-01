/**
 * Project settings shared by the Nuxt module and the `manage` CLI, so both agree on paths.
 * Read from the nearest package.json that has a `knit` key (usually the workspace root).
 */
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'pathe'
import { DEFAULT_DATA_DIR } from './constants'

export interface KnitSettings {
  /** Consuming Nuxt app, relative to the settings root. */
  app: string
  /** Where `startapp` creates new layers, relative to the settings root. */
  layersDir: string
  /** Migrations folder, relative to the app. */
  migrationsDir: string
  /** The Knit version the project's template files match (written by create-knit and `knit upgrade`). */
  template?: string
}

export const DEFAULT_SETTINGS: KnitSettings = {
  app: 'apps/web',
  layersDir: 'layers',
  migrationsDir: 'server/database/migrations',
}

export interface ResolvedSettings {
  /** Directory holding the package.json with the `knit` key (or the workspace root). */
  root: string
  settings: KnitSettings
}

function readKnitKey(pkgPath: string): Partial<KnitSettings> | undefined {
  try {
    const pkg = JSON.parse(readFileSync(pkgPath, 'utf8')) as { knit?: Partial<KnitSettings> }
    return pkg.knit
  }
  catch {
    return undefined
  }
}

/** Walks up from `from` to the first package.json with `knit`, or the pnpm workspace root. */
export function resolveSettings(from: string): ResolvedSettings | undefined {
  let dir = resolve(from)
  while (true) {
    const pkgPath = join(dir, 'package.json')
    const own = existsSync(pkgPath) ? readKnitKey(pkgPath) : undefined
    if (own || existsSync(join(dir, 'pnpm-workspace.yaml'))) {
      return { root: dir, settings: { ...DEFAULT_SETTINGS, ...own } }
    }
    const parent = dirname(dir)
    if (parent === dir) return undefined
    dir = parent
  }
}

/** Resolves the app's migrations folder and data dir (honouring NUXT_KNIT_DATA_DIR). */
export function appPaths(appDir: string, settings: KnitSettings = DEFAULT_SETTINGS): {
  migrationsDir: string
  dataDir: string
} {
  const envDataDir = process.env['NUXT_KNIT_DATA_DIR']
  return {
    migrationsDir: resolve(appDir, settings.migrationsDir),
    dataDir: resolve(appDir, envDataDir || DEFAULT_DATA_DIR),
  }
}
