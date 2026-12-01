import { enqueue as enqueueTask, getTaskRow, rowToResult, type KnitTaskName, type QueueDatabase, type TaskResultOf } from '../lib/tasks'

/**
 * Enqueues a task defined in a layer's `server/tasks/*.ts`.
 * Backend: `runtimeConfig.knit.tasks.backend` (`immediate` runs it now; `database` queues it).
 *
 * By name, the payload and the result are typed from the task's `defineTask()` (`Knit.Tasks`):
 * @example const info = await enqueue('blog.word-count', { postId: 1 })
 */
export const enqueue: typeof enqueueTask = enqueueTask

/**
 * Looks up a queued task's status/result by id (database backend). Narrow on `name`, or name the
 * task: `getTaskResult<'blog.stats'>(id)`.
 */
export async function getTaskResult<N extends KnitTaskName = KnitTaskName>(id: string): Promise<TaskResultOf<N> | null> {
  const row = await getTaskRow(useDB() as unknown as QueueDatabase, id)
  return row ? rowToResult(row) as TaskResultOf<N> : null
}
