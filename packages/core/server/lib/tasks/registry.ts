import type { KnitTask, TaskDefinition, TaskResultInfo } from './types'
import { knitError } from '../../../shared/errors'

type AnyTask = KnitTask<unknown, unknown>

const registry = new Map<string, AnyTask>()

/** Nitro-compatible `run(event)`; bound lazily to avoid a cycle with the runner. */
let nitroRunner: ((task: AnyTask, payload: unknown) => Promise<TaskResultInfo>) | undefined

/** @internal */
export function setNitroTaskRunner(runner: (task: AnyTask, payload: unknown) => Promise<TaskResultInfo>): void {
  nitroRunner = runner
}

/**
 * Defines a task. Export it from a layer's `server/tasks/*.ts` and it is
 * discovered by the server and by `manage worker` / `manage runtask`.
 *
 * The literal `name` and the payload / return types of `run` end up in `Knit.Tasks`, which types
 * `enqueue('blog.word-count', { postId: 1 })`.
 *
 * @signature function defineTask<P, R>(definition: TaskDefinition<P, R>): KnitTask<P, R>
 * @example
 * // layers/blog/server/tasks/blog.ts
 * export const wordCount = defineTask({
 *   name: 'blog.word-count',
 *   maxAttempts: 5,
 *   async run(payload: { postId: number }, ctx) {
 *     const [row] = await ctx.db.select().from(post).where(eq(post.id, payload.postId))
 *     return { words: row?.body.split(/\s+/).length ?? 0 }
 *   },
 * })
 * @example
 * // A scheduled task: enqueued every night at 03:00
 * export const purgeDrafts = defineTask({
 *   name: 'blog.purge-drafts',
 *   schedule: '0 3 * * *',
 *   async run(_payload, ctx) { ctx.log('purging old drafts') },
 * })
 */
export function defineTask<P = unknown, R = unknown, const N extends string = string>(definition: TaskDefinition<P, R, N>): KnitTask<P, R, N> {
  if (!definition.name) throw knitError('KNIT_E1703', 'defineTask(): `name` is required.')
  if (typeof definition.run !== 'function') throw knitError('KNIT_E1703', `defineTask(${definition.name}): \`run\` must be a function.`)
  const task: KnitTask<P, R, N> = {
    kind: 'knit-task',
    definition,
    meta: { name: definition.name, description: definition.description },
    async run(event) {
      if (!nitroRunner) throw knitError('KNIT_E1701', '[knit:tasks] Tasks are not set up in this process. Run this task with `pnpm manage runtask <name>` or from the running server.')
      return { result: await nitroRunner(task as unknown as AnyTask, event.payload ?? {}) }
    },
  }
  return task
}

/** True when `value` is a task made by `defineTask()`. */
export function isKnitTask(value: unknown): value is AnyTask {
  return !!value && typeof value === 'object' && (value as { kind?: unknown }).kind === 'knit-task'
}

/**
 * Adds one task to the process registry (`registerTaskModules` does this for every discovered task).
 * @internal
 */
export function registerTask(task: AnyTask): void {
  registry.set(task.definition.name, task)
}

/**
 * Registers every task exported by the given modules (the generated `#knit/tasks` barrel,
 * or modules the CLI imported). Returns the number of tasks found.
 * @internal
 */
export function registerTaskModules(modules: Record<string, Record<string, unknown>>): number {
  let count = 0
  for (const mod of Object.values(modules)) {
    const seen = new Set<unknown>()
    for (const value of Object.values(mod)) {
      if (!isKnitTask(value) || seen.has(value)) continue
      seen.add(value)
      registerTask(value)
      count++
    }
  }
  return count
}

/** The registered task with this name, or `undefined`. */
export function getTask(name: string): AnyTask | undefined {
  return registry.get(name)
}

/** Every registered task, sorted by name. */
export function listTasks(): AnyTask[] {
  return [...registry.values()].sort((a, b) => a.definition.name.localeCompare(b.definition.name))
}

export type { AnyTask }
