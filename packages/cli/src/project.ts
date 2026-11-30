/**
 * Resolves the "project" the CLI operates on: the workspace root, the consuming Nuxt app,
 * its layers (via Nuxt's own config loader) and every discovered layer schema.
 */
import { existsSync } from 'node:fs'
import { loadNuxtConfig } from '@nuxt/kit'
import {
  discoverLayerAdmins,
  discoverLayerSchemas,
  type DiscoveredAdmin,
  type DiscoveredSchema,
} from '@framework/core/kernel'
import { appPaths, resolveSettings, type FrameworkSettings } from '@framework/core/kernel/settings'
import { join, resolve } from 'pathe'

export type { FrameworkSettings }

export interface Project {
  root: string
  settings: FrameworkSettings
  appDir: string
  layersDir: string
  migrationsDir: string
  /** PGlite data directory; mirrors `runtimeConfig.framework.dataDir` in the app. */
  dataDir: string
}

export interface LoadedProject extends Project {
  schemas: DiscoveredSchema[]
  admins: DiscoveredAdmin[]
}

/** Loads `<app>/.env` like `nuxt dev` does, without overriding variables already set. */
function loadAppEnv(appDir: string): void {
  const envFile = join(appDir, '.env')
  if (existsSync(envFile)) process.loadEnvFile(envFile)
}

/** Cheap resolution (no Nuxt config evaluation) — enough for `startapp`. */
export function resolveProject(cwd: string = process.cwd()): Project {
  const resolved = resolveSettings(cwd)
  if (!resolved) {
    throw new Error(`Could not find a Knit project above ${cwd}. Run \`pnpm manage\` inside the project.`)
  }
  const { root, settings } = resolved
  const appDir = resolve(root, settings.app)
  if (!existsSync(appDir)) throw new Error(`Configured app "${settings.app}" does not exist at ${appDir}.`)
  loadAppEnv(appDir)
  return {
    root,
    settings,
    appDir,
    layersDir: resolve(root, settings.layersDir),
    ...appPaths(appDir, settings),
  }
}

/** Full resolution: evaluates the app's `nuxt.config` (and every layer) to find schemas. */
export async function loadProject(cwd?: string): Promise<LoadedProject> {
  const project = resolveProject(cwd)
  const options = await loadNuxtConfig({ cwd: project.appDir })
  const schemas = discoverLayerSchemas(options._layers)
  if (schemas.length === 0) {
    throw new Error('No layer schemas found. Is `@framework/core` in the app\'s `extends`?')
  }
  return { ...project, schemas, admins: discoverLayerAdmins(options._layers) }
}
