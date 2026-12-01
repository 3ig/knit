import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  claimScheduledRun,
  configureTasks,
  createScheduler,
  defineTask,
  knitTaskSchedule,
  registerTask,
  type QueueDatabase,
} from '../../server/lib/tasks'
import { createTestDatabase, type TestDatabase } from '../../testing'
import { schema } from './fixtures'

let t: TestDatabase<typeof schema>
const runs: string[] = []

beforeAll(async () => {
  t = await createTestDatabase({ schema })
  configureTasks({ backend: 'immediate', db: () => t.db as unknown as QueueDatabase, maxAttempts: 1, retryDelay: 1, log: () => {} })
  registerTask(defineTask({ name: 'test.every-minute', schedule: '* * * * *', run: () => void runs.push('ran') }))
})
afterAll(async () => {
  await t.close()
})

describe('scheduled runs across processes', () => {
  it('claimScheduledRun is true once per task and time', async () => {
    const db = t.db as unknown as QueueDatabase
    const at = new Date('2026-12-01T10:05:00Z')
    expect(await claimScheduledRun(db, 'test.claim', at, 'a')).toBe(true)
    expect(await claimScheduledRun(db, 'test.claim', at, 'b')).toBe(false)
    expect(await claimScheduledRun(db, 'test.claim', new Date('2026-12-01T10:06:00Z'), 'b')).toBe(true)
  })

  it('prunes claims older than a week on the hour', async () => {
    const db = t.db as unknown as QueueDatabase
    await claimScheduledRun(db, 'test.prune', new Date('2026-11-01T00:00:00Z'), 'a')
    await claimScheduledRun(db, 'test.prune', new Date('2026-12-01T12:00:00Z'), 'a')
    const left = (await t.db.select().from(knitTaskSchedule)).filter(r => r.name === 'test.prune')
    expect(left.map(r => r.runAt.toISOString())).toEqual(['2026-12-01T12:00:00.000Z'])
  })

  it('two schedulers (two server instances) run a due task once', async () => {
    runs.length = 0
    const start = new Date('2026-12-01T11:00:30Z')
    const now = new Date('2026-12-01T11:01:30Z')
    const a = createScheduler(start)
    const b = createScheduler(start)
    const [dueA, dueB] = await Promise.all([a.tick(now), b.tick(now)])
    expect([...dueA, ...dueB].filter(n => n === 'test.every-minute')).toHaveLength(1)
    expect(runs).toEqual(['ran'])
  })

  it('a custom claim can veto a run', async () => {
    runs.length = 0
    const scheduler = createScheduler(new Date('2026-12-01T11:10:30Z'), async () => false)
    expect(await scheduler.tick(new Date('2026-12-01T11:11:30Z'))).toEqual([])
    expect(runs).toEqual([])
  })
})
