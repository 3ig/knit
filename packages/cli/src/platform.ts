/**
 * Platform helpers for CLI commands: loads the app's Nuxt config (for runtimeConfig defaults and
 * layers), discovers layer task modules and configures the tasks runtime against PGlite.
 */
import { pathToFileURL } from 'node:url'
import { loadNuxtConfig } from '@nuxt/kit'
import { discoverLayerModules } from '@knit-framework/core/kernel/platform'
import {
  configureTasks,
  listTasks,
  parseBackend,
  registerTaskModules,
  type QueueDatabase,
  type TaskBackend,
} from '@knit-framework/core/tasks'
import { resolve } from 'pathe'
import { closeProjectDatabase, openProjectDatabase } from './database'
import { loadProject, type LoadedProject } from './project'

type Config = Record<string, unknown>

export interface ProjectConfig {
  project: LoadedProject
  layers: Awaited<ReturnType<typeof loadNuxtConfig>>['_layers']
  /** `runtimeConfig` from nuxt.config (env overrides are applied by `env()`). */
  runtimeConfig: Config
}

export async function loadProjectConfig(): Promise<ProjectConfig> {
  const project = await loadProject()
  const options = await loadNuxtConfig({ cwd: project.appDir })
  return { project, layers: options._layers, runtimeConfig: options.runtimeConfig as unknown as Config }
}

/** Reads `runtimeConfig.<path>` with Nuxt's env override rule (`NUXT_` + SNAKE_CASE path). */
export function configValue(config: Config, path: string): unknown {
  const envName = `NUXT_${path.replace(/\./g, '_').replace(/([a-z0-9])([A-Z])/g, '$1_$2').toUpperCase()}`
  const fromEnv = process.env[envName]
  if (fromEnv !== undefined && fromEnv !== '') return fromEnv
  let current: unknown = config
  for (const key of path.split('.')) {
    if (!current || typeof current !== 'object') return undefined
    current = (current as Config)[key]
  }
  return current
}

export function configString(config: Config, path: string, fallback = ''): string {
  const value = configValue(config, path)
  return value === undefined || value === null ? fallback : String(value)
}

export function configNumber(config: Config, path: string, fallback: number): number {
  const value = Number(configValue(config, path))
  return Number.isFinite(value) && value > 0 ? value : fallback
}

export interface TaskEnvironment extends ProjectConfig {
  db: QueueDatabase
  backend: TaskBackend
  close: () => Promise<void>
}

/** Opens the database, imports every layer's `server/tasks/*.ts` and configures the runtime. */
export async function openTaskEnvironment(options: { backend?: TaskBackend } = {}): Promise<TaskEnvironment> {
  const loaded = await loadProjectConfig()
  const modules = discoverLayerModules(loaded.layers, 'tasks')
  const imported: Record<string, Record<string, unknown>> = {}
  for (const m of modules) {
    imported[m.id] = await import(pathToFileURL(resolve(m.path)).href) as Record<string, unknown>
  }
  registerTaskModules(imported)

  const { db } = await openProjectDatabase(loaded.project)
  const queueDb = db as unknown as QueueDatabase
  const backend = options.backend ?? parseBackend(configValue(loaded.runtimeConfig, 'knit.tasks.backend'))
  configureTasks({
    backend,
    db: () => queueDb,
    maxAttempts: configNumber(loaded.runtimeConfig, 'knit.tasks.maxAttempts', 3),
    retryDelay: configNumber(loaded.runtimeConfig, 'knit.tasks.retryDelay', 10),
    log: (...args) => console.log(...args),
  })
  return {
    ...loaded,
    db: queueDb,
    backend,
    close: async () => {
      await closeProjectDatabase(db)
    },
  }
}

export { listTasks }
