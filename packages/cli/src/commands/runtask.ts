import { enqueue, executeTask, getTask } from '@knit-framework/core/tasks'
import { defineCommand } from 'citty'
import { consola } from 'consola'
import { listTasks, openTaskEnvironment } from '../platform'
import { knitError } from '@knit-framework/core/errors'

function parsePayload(raw: string | undefined): unknown {
  if (!raw) return {}
  try {
    return JSON.parse(raw) as unknown
  }
  catch (error) {
    throw knitError('KNIT_E2001', `--payload is not valid JSON: ${error instanceof Error ? error.message : String(error)}`)
  }
}

export default defineCommand({
  meta: {
    name: 'runtask',
    description: 'Run a task now, in this process (or --enqueue it on the database queue).',
  },
  args: {
    name: { type: 'positional', description: 'Task name, e.g. blog.word-count (omit to list tasks)', required: false },
    payload: { type: 'string', description: 'JSON payload, e.g. \'{"postId":1}\'' },
    enqueue: { type: 'boolean', description: 'Insert into the database queue instead of running now', default: false },
    json: { type: 'boolean', description: 'With no name: list tasks as JSON. With a name: print the outcome as JSON ({ name, id, enqueued } with --enqueue)', default: false },
  },
  async run({ args }) {
    const env = await openTaskEnvironment({ backend: args.enqueue ? 'database' : 'immediate' })
    try {
      if (!args.name) {
        const tasks = listTasks()
        if (args.json) {
          console.log(JSON.stringify(tasks.map(t => ({ name: t.definition.name, schedule: t.definition.schedule ?? null, description: t.definition.description ?? null })), null, 2))
          return
        }
        if (!tasks.length) consola.info('No tasks defined. Add one in a layer\'s server/tasks/*.ts.')
        for (const t of tasks) {
          console.log(` • ${t.definition.name}${t.definition.schedule ? `  [${t.definition.schedule}]` : ''}${t.definition.description ? `  ${t.definition.description}` : ''}`)
        }
        return
      }
      const task = getTask(args.name)
      if (!task) {
        throw knitError('KNIT_E1702', `Unknown task "${args.name}". Known: ${listTasks().map(t => t.definition.name).join(', ') || '(none)'}`)
      }
      const payload = parsePayload(args.payload)

      if (args.enqueue) {
        const info = await enqueue(task, payload)
        if (args.json) console.log(JSON.stringify({ name: info.name, id: info.id, enqueued: true }, null, 2))
        else consola.success(`Enqueued ${info.name} (${info.id}). Run \`pnpm manage worker\` to process it.`)
        return
      }

      const started = Date.now()
      const outcome = await executeTask(task, payload, { id: null, attempt: 1 })
      if (args.json) {
        console.log(JSON.stringify({ name: task.definition.name, ms: Date.now() - started, ...outcome }, null, 2))
        if (!outcome.ok) process.exitCode = 1
        return
      }
      if (!outcome.ok) throw knitError('KNIT_E1704', `${task.definition.name} failed:\n${outcome.error}`)
      consola.success(`${task.definition.name} finished in ${Date.now() - started}ms`)
      if (outcome.result !== null && outcome.result !== undefined) console.log(JSON.stringify(outcome.result, null, 2))
    }
    finally {
      await env.close()
    }
  },
})
