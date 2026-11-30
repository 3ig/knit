import { enqueue as enqueueTask, getTaskRow, rowToResult, type EnqueueOptions, type KnitTask, type QueueDatabase, type TaskResultInfo } from '../lib/tasks'

/**
 * Enqueues a task defined in a layer's `server/tasks/*.ts` (Django `task.enqueue()`).
 * Backend: `runtimeConfig.knit.tasks.backend` (`immediate` runs it now; `database` queues it).
 */
export function enqueue<P>(task: string | KnitTask<P>, payload?: P, options?: EnqueueOptions): Promise<TaskResultInfo> {
  return enqueueTask(task, payload, options)
}

/** Looks up a queued task's status/result by id (database backend). */
export async function getTaskResult(id: string): Promise<TaskResultInfo | null> {
  const row = await getTaskRow(useDB() as unknown as QueueDatabase, id)
  return row ? rowToResult(row) : null
}
