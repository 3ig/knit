/**
 * Platform helpers for CLI commands: loads the app's Nuxt config (for runtimeConfig defaults and
 * layers), discovers layer task modules and configures the tasks runtime against PGlite.
 */
import { pathToFileURL } from 'node:url'
import { loadNuxtConfig } from '@nuxt/kit'
import type { ConfigProblem, KnitConfig } from '@knit-framework/core/config'
import { discoverLayerModules } from '@knit-framework/core/kernel/platform'
import { configureMail, mailSettingsFrom } from '@knit-framework/core/mail'
import { configureHistory } from '@knit-framework/core/models'
import {
  configureTasks,
  listTasks,
  registerTaskModules,
  type QueueDatabase,
  type TaskBackend,
} from '@knit-framework/core/tasks'
import { resolve } from 'pathe'
import { closeProjectDatabase, openProjectDatabase } from './database'
import { projectSettings } from './settings'
import { loadProject, type LoadedProject } from './project'

export { configNumber, configString, configValue, configWithEnv, projectSettings } from './settings'

type Config = Record<string, unknown>

export interface ProjectConfig {
  project: LoadedProject
  layers: Awaited<ReturnType<typeof loadNuxtConfig>>['_layers']
  /** `runtimeConfig` from nuxt.config, before env overrides (read values with `config`, or `configValue`). */
  runtimeConfig: Config
  /** Knit's settings as the server would see them (env overrides applied), checked and normalised. */
  config: KnitConfig
  /** What is wrong with them (development rules; `knit check --deploy` adds the production ones). */
  configProblems: ConfigProblem[]
}

export async function loadProjectConfig(): Promise<ProjectConfig> {
  const project = await loadProject()
  const options = await loadNuxtConfig({ cwd: project.appDir })
  const runtimeConfig = options.runtimeConfig as unknown as Config
  const { config, problems } = projectSettings(runtimeConfig)
  return { project, layers: options._layers, runtimeConfig, config, configProblems: problems }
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
  const backend = options.backend ?? loaded.config.knit.tasks.backend
  configureTasks({
    backend,
    db: () => queueDb,
    maxAttempts: loaded.config.knit.tasks.maxAttempts,
    retryDelay: loaded.config.knit.tasks.retryDelay,
    log: (...args) => console.log(...args),
  })
  // The core history-pruning task reads how long to keep change history.
  configureHistory({ keepDays: loaded.config.knit.history.keepDays })
  // The core `knit.send-mail` task sends queued email with the project's mailer.
  configureMail({ ...mailSettingsFrom(loaded.config.mail), queueSecret: loaded.config.betterAuth.secret || undefined })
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
