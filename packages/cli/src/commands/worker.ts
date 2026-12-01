import { queueStats, requeueRunningTasks, runWorker } from '@knit-framework/core/tasks'
import { defineCommand } from 'citty'
import { consola } from 'consola'
import { configNumber, listTasks, openTaskEnvironment } from '../platform'

export default defineCommand({
  meta: {
    name: 'worker',
    description: 'Process the database task queue and run scheduled tasks (Django 6.0 `db_worker`).',
  },
  args: {
    concurrency: { type: 'string', description: 'Parallel task slots', default: '1' },
    interval: { type: 'string', description: 'Poll interval in ms (default: knit.tasks.pollInterval)' },
    burst: { type: 'boolean', description: 'Exit once the queue is empty', default: false },
    schedule: { type: 'boolean', description: 'Run cron-scheduled tasks (--no-schedule to disable)', default: true },
  },
  async run({ args }) {
    const env = await openTaskEnvironment({ backend: 'database' })
    try {
      const tasks = listTasks()
      const scheduled = tasks.filter(t => t.definition.schedule)
      const requeued = await requeueRunningTasks(env.db)
      const stats = await queueStats(env.db)
      consola.box([
        `Knit worker · ${tasks.length} task(s): ${tasks.map(t => t.definition.name).join(', ') || '(none)'}`,
        scheduled.length && args.schedule
          ? `Scheduled: ${scheduled.map(t => `${t.definition.name} (${t.definition.schedule})`).join(', ')}`
          : 'Scheduled: (none)',
        `Queue: ${stats.pending} pending · ${stats.running} running · ${stats.succeeded} succeeded · ${stats.failed} failed`,
        requeued ? `Requeued ${requeued} interrupted task(s).` : '',
        args.burst ? 'Burst mode: exits when the queue is empty.' : 'Ctrl+C to stop (running tasks finish first).',
      ].filter(Boolean).join('\n'))

      const controller = new AbortController()
      let stopping = false
      const stop = (signal: NodeJS.Signals): void => {
        if (stopping) {
          consola.warn('Forced exit.')
          process.exit(1)
        }
        stopping = true
        consola.info(`${signal} received: finishing running tasks… (again to force)`)
        controller.abort()
      }
      process.on('SIGINT', stop)
      process.on('SIGTERM', stop)

      const result = await runWorker({
        db: env.db,
        concurrency: Number(args.concurrency) || 1,
        pollInterval: Number(args.interval) || configNumber(env.runtimeConfig, 'knit.tasks.pollInterval', 1000),
        schedule: args.schedule,
        burst: args.burst,
        signal: controller.signal,
        log: (...parts) => console.log(...parts),
      })
      process.off('SIGINT', stop)
      process.off('SIGTERM', stop)
      consola.success(`Worker stopped: ${result.succeeded} succeeded, ${result.failed} failed, ${result.retried} retried.`)
    }
    finally {
      await env.close()
    }
  },
})
