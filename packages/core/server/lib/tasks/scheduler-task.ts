/**
 * Nitro task `knit:scheduler`, registered by the platform module and run every minute by
 * Nitro's `scheduledTasks`: enqueues every `defineTask({ schedule })` task that is due.
 */
import { runScheduledTick } from './worker'

export default {
  meta: {
    name: 'knit:scheduler',
    description: 'Enqueues due scheduled Knit tasks.',
  },
  async run(): Promise<{ result: string[] }> {
    return { result: await runScheduledTick(new Date()) }
  },
}
