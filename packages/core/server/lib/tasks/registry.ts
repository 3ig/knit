import type { KnitTask, TaskDefinition, TaskResultInfo } from './types'

type AnyTask = KnitTask<unknown, unknown>

const registry = new Map<string, AnyTask>()

/** Nitro-compatible `run(event)`; bound lazily to avoid a cycle with the runner. */
let nitroRunner: ((task: AnyTask, payload: unknown) => Promise<TaskResultInfo>) | undefined

export function setNitroTaskRunner(runner: (task: AnyTask, payload: unknown) => Promise<TaskResultInfo>): void {
  nitroRunner = runner
}

/**
 * Defines a task (Django 6.0 `@task`). Export it from a layer's `server/tasks/*.ts` and it is
 * discovered by the server and by `manage worker` / `manage runtask`:
 *
 * ```ts
 * import { defineTask } from '@knit-framework/core/tasks'
 * export default defineTask({
 *   name: 'blog.word-count',
 *   async run(payload: { postId: number }, ctx) { … },
 * })
 * ```
 */
export function defineTask<P = unknown, R = unknown>(definition: TaskDefinition<P, R>): KnitTask<P, R> {
  if (!definition.name) throw new TypeError('defineTask(): `name` is required.')
  if (typeof definition.run !== 'function') throw new TypeError(`defineTask(${definition.name}): \`run\` must be a function.`)
  const task: KnitTask<P, R> = {
    kind: 'knit-task',
    definition,
    meta: { name: definition.name, description: definition.description },
    async run(event) {
      if (!nitroRunner) throw new Error('Knit tasks are not configured in this process.')
      return { result: await nitroRunner(task as unknown as AnyTask, event.payload ?? {}) }
    },
  }
  return task
}

export function isKnitTask(value: unknown): value is AnyTask {
  return !!value && typeof value === 'object' && (value as { kind?: unknown }).kind === 'knit-task'
}

export function registerTask(task: AnyTask): void {
  registry.set(task.definition.name, task)
}

/**
 * Registers every task exported by the given modules (the generated `#framework/tasks` barrel,
 * or modules the CLI imported). Returns the number of tasks found.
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

export function getTask(name: string): AnyTask | undefined {
  return registry.get(name)
}

export function listTasks(): AnyTask[] {
  return [...registry.values()].sort((a, b) => a.definition.name.localeCompare(b.definition.name))
}

export type { AnyTask }
