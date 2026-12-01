/**
 * Project settings shared by the Nuxt module and the `manage` CLI, so both agree on paths.
 * Read from the nearest package.json that has a `framework` key (usually the workspace root).
 */
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'pathe'
import { DEFAULT_DATA_DIR } from './constants'

export interface FrameworkSettings {
  /** Consuming Nuxt app, relative to the settings root. */
  app: string
  /** Where `startapp` creates new layers, relative to the settings root. */
  layersDir: string
  /** Migrations folder, relative to the app. */
  migrationsDir: string
}

export const DEFAULT_SETTINGS: FrameworkSettings = {
  app: 'apps/web',
  layersDir: 'layers',
  migrationsDir: 'server/database/migrations',
}

export interface ResolvedSettings {
  /** Directory holding the package.json with the `framework` key (or the workspace root). */
  root: string
  settings: FrameworkSettings
}

function readFrameworkKey(pkgPath: string): Partial<FrameworkSettings> | undefined {
  try {
    const pkg = JSON.parse(readFileSync(pkgPath, 'utf8')) as { framework?: Partial<FrameworkSettings> }
    return pkg.framework
  }
  catch {
    return undefined
  }
}

/** Walks up from `from` to the first package.json with `framework`, or the pnpm workspace root. */
export function resolveSettings(from: string): ResolvedSettings | undefined {
  let dir = resolve(from)
  while (true) {
    const pkgPath = join(dir, 'package.json')
    const own = existsSync(pkgPath) ? readFrameworkKey(pkgPath) : undefined
    if (own || existsSync(join(dir, 'pnpm-workspace.yaml'))) {
      return { root: dir, settings: { ...DEFAULT_SETTINGS, ...own } }
    }
    const parent = dirname(dir)
    if (parent === dir) return undefined
    dir = parent
  }
}

/** Resolves the app's migrations folder and data dir (honouring NUXT_FRAMEWORK_DATA_DIR). */
export function appPaths(appDir: string, settings: FrameworkSettings = DEFAULT_SETTINGS): {
  migrationsDir: string
  dataDir: string
} {
  const envDataDir = process.env['NUXT_FRAMEWORK_DATA_DIR']
  return {
    migrationsDir: resolve(appDir, settings.migrationsDir),
    dataDir: resolve(appDir, envDataDir || DEFAULT_DATA_DIR),
  }
}
