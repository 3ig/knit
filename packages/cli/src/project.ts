/**
 * Resolves the "project" the CLI operates on: the workspace root, the consuming Nuxt app,
 * its layers (via Nuxt's own config loader) and every discovered layer schema.
 */
import { existsSync } from 'node:fs'
import { loadNuxtConfig } from '@nuxt/kit'
import {
  appLabelsOf,
  discoverLayerAdmins,
  discoverLayerSchemas,
  layerName,
  type DiscoveredAdmin,
  type DiscoveredSchema,
  type LayerLike,
} from '@knit-framework/core/kernel'
import { appPaths, resolveSettings, type KnitSettings } from '@knit-framework/core/kernel/settings'
import type { ManageLayer, ManageProject } from '@knit-framework/core/commands'
import { resolveDatabaseUrl } from '@knit-framework/core/db'
import { setAppLabels } from '@knit-framework/core/auth/types'
import { join, resolve } from 'pathe'
import { knitError } from '@knit-framework/core/errors'

export type { KnitSettings }

export interface Project {
  root: string
  settings: KnitSettings
  appDir: string
  layersDir: string
  migrationsDir: string
  /** PGlite data directory; mirrors `runtimeConfig.knit.dataDir` in the app. */
  dataDir: string
  /** `DATABASE_URL` (postgres://…) when set; the project then runs on Postgres instead of PGlite. */
  databaseUrl?: string
}

export interface LoadedProject extends Project, ManageProject {
  schemas: DiscoveredSchema[]
  admins: DiscoveredAdmin[]
  /** Every layer in install order: core first, feature layers, the app last. */
  layers: ManageLayer[]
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
    throw knitError('KNIT_E1106', `Could not find a Knit project above ${cwd}. Run \`pnpm manage\` inside the project.`)
  }
  const { root, settings } = resolved
  const appDir = resolve(root, settings.app)
  if (!existsSync(appDir)) throw knitError('KNIT_E1107', `Configured app "${settings.app}" does not exist at ${appDir}.`)
  loadAppEnv(appDir)
  return {
    root,
    settings,
    appDir,
    layersDir: resolve(root, settings.layersDir),
    ...appPaths(appDir, settings),
    databaseUrl: resolveDatabaseUrl(),
  }
}

/** Full resolution: evaluates the app's `nuxt.config` (and every layer) to find schemas. */
export async function loadProject(cwd?: string): Promise<LoadedProject> {
  const project = resolveProject(cwd)
  const options = await loadNuxtConfig({ cwd: project.appDir })
  const schemas = discoverLayerSchemas(options._layers)
  if (schemas.length === 0) {
    throw knitError('KNIT_E1108', 'No layer schemas found. Is `@knit-framework/core` in the app\'s `extends`?')
  }
  // Before any admin.ts or schema module is imported: they derive apps from these labels.
  setAppLabels(appLabelsOf(schemas))
  // Same ordering as schema discovery: Nuxt lists the app first; move it last.
  const nuxtLayers: readonly LayerLike[] = options._layers.length > 1 ? [...options._layers.slice(1), options._layers[0]!] : options._layers
  const seen = new Set<string>()
  const layers: ManageLayer[] = []
  for (const layer of nuxtLayers) {
    const rootDir = resolve(layer.config.rootDir ?? layer.cwd)
    if (seen.has(rootDir)) continue
    seen.add(rootDir)
    layers.push({ name: layerName(layer), rootDir })
  }
  return { ...project, schemas, admins: discoverLayerAdmins(options._layers), layers }
}
