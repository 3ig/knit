import { taskModules } from '#framework/tasks'
import {
  configureTasks,
  listTasks,
  parseBackend,
  registerTaskModules,
  requeueRunningTasks,
  runWorker,
  startProcessScheduler,
  type QueueDatabase,
} from '../lib/tasks'
import { formatLogArgs, getLogger } from '../lib/logger'

// Resolved per call: plugins/0.logger.ts configures the logger first.
const tasksLog = { info: (msg: string) => getLogger('tasks').info(msg), withError: (e: unknown) => getLogger('tasks').withError(e) }

/**
 * Tasks runtime for the server: registers every layer's `server/tasks/*.ts`, configures the
 * backend, starts the scheduler clock (Nitro's `scheduledTasks` ticks it every minute) and, for
 * the database backend, processes the queue in-process (PGlite is single-process, so
 * `manage worker` can only run while the server is stopped).
 *
 * Named `00.` so its `close` hook runs before the database plugin closes PGlite.
 */
export default defineNitroPlugin((nitroApp) => {
  // `taskModules` is used at runtime so production bundling keeps the generated barrel.
  registerTaskModules(taskModules)
  const config = useRuntimeConfig().knit.tasks
  const backend = parseBackend(config.backend)
  const db = (): QueueDatabase => useDB() as unknown as QueueDatabase
  configureTasks({
    backend,
    db,
    maxAttempts: Number(config.maxAttempts) || 3,
    retryDelay: Number(config.retryDelay) || 10,
    log: (...args) => tasksLog.info(formatLogArgs(args)),
  })
  startProcessScheduler()
  if (import.meta.dev) {
    const tasks = listTasks()
    if (tasks.length) tasksLog.info(`${tasks.length} task(s) (${backend} backend): ${tasks.map(t => t.definition.name).join(', ')}`)
  }

  if (backend !== 'database' || !frameworkToggle(config.serverWorker)) return
  const controller = new AbortController()
  const worker = useFrameworkReady()
    .then(async () => {
      const requeued = await requeueRunningTasks(db())
      if (requeued) tasksLog.info(`Requeued ${requeued} interrupted task(s).`)
      return runWorker({
        db: db(),
        schedule: false, // Nitro's scheduledTasks drives the schedule while the server runs.
        pollInterval: Number(config.pollInterval) || 1000,
        signal: controller.signal,
        log: (...args) => tasksLog.info(formatLogArgs(args)),
      })
    })
    .catch((error: unknown) => {
      tasksLog.withError(error).error('In-server worker stopped')
    })
  nitroApp.hooks.hook('close', async () => {
    controller.abort()
    await worker
  })
})
