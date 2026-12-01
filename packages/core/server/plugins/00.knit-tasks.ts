import { taskModules } from '#knit/tasks'
import {
  configureTasks,
  listTasks,
  registerTaskModules,
  requeueInterruptedTasks,
  runWorker,
  startProcessScheduler,
  type QueueDatabase,
} from '../lib/tasks'
import { hostname } from 'node:os'
import { formatLogArgs, getLogger } from '../lib/logger'

function processAlive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  }
  catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM'
  }
}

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
  const config = useKnitConfig().knit.tasks
  const backend = config.backend
  const db = (): QueueDatabase => useDB() as unknown as QueueDatabase
  configureTasks({
    backend,
    db,
    maxAttempts: config.maxAttempts,
    retryDelay: config.retryDelay,
    log: (...args) => tasksLog.info(formatLogArgs(args)),
  })
  startProcessScheduler()
  if (import.meta.dev) {
    const tasks = listTasks()
    if (tasks.length) tasksLog.info(`${tasks.length} task(s) (${backend} backend): ${tasks.map(t => t.definition.name).join(', ')}`)
  }

  if (backend !== 'database' || !knitToggle(config.serverWorker)) return
  const controller = new AbortController()
  const worker = useKnitReady()
    .then(async () => {
      // Only tasks whose worker is gone: other instances may be running theirs right now.
      const requeued = await requeueInterruptedTasks(db(), {
        host: hostname(),
        alive: processAlive,
        staleBefore: new Date(Date.now() - config.staleAfter * 1000),
      })
      if (requeued) tasksLog.info(`Requeued ${requeued} interrupted task(s).`)
      return runWorker({
        db: db(),
        schedule: false, // Nitro's scheduledTasks drives the schedule while the server runs.
        pollInterval: config.pollInterval,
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
