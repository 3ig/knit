import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  claimScheduledRun,
  configureTasks,
  createScheduler,
  defineTask,
  insertTask,
  knitTask,
  knitTaskSchedule,
  requeueInterruptedTasks,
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

describe('requeueing interrupted tasks at startup', () => {
  it('requeues only tasks whose worker is gone, never another live worker\'s', async () => {
    const db = t.db as unknown as QueueDatabase
    const now = Date.now()
    const running = async (name: string, lockedBy: string, startedAt: Date): Promise<string> => {
      const row = await insertTask(db, { name, payload: {}, maxAttempts: 1 })
      await t.db.update(knitTask).set({ status: 'running', lockedBy, startedAt }).where(eq(knitTask.id, row.id))
      return row.id
    }
    const deadHere = await running('test.dead-here', 'web-1:1111', new Date(now - 5_000))
    const liveHere = await running('test.live-here', 'web-1:2222', new Date(now - 5_000))
    const otherHost = await running('test.other-host', 'web-2:1111', new Date(now - 5_000))
    const stale = await running('test.stale', 'web-2:3333', new Date(now - 7_200_000))

    const requeued = await requeueInterruptedTasks(db, { host: 'web-1', alive: pid => pid === 2222, staleBefore: new Date(now - 3_600_000) })
    expect(requeued).toBe(2)
    const status = async (id: string): Promise<string | undefined> => (await t.db.select().from(knitTask).where(eq(knitTask.id, id)))[0]?.status
    expect(await status(deadHere)).toBe('pending')
    expect(await status(stale)).toBe('pending')
    expect(await status(liveHere)).toBe('running')
    expect(await status(otherHost)).toBe('running')
  })
})
