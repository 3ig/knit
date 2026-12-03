import { hostname } from 'node:os'
import { eq, sql } from 'drizzle-orm'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import {
  claimNextTask,
  claimScheduledRun,
  completeTask,
  configureTasks,
  createScheduler,
  defineTask,
  failTask,
  insertTask,
  knitTask,
  knitTaskSchedule,
  renewTaskLease,
  requeueInterruptedTasks,
  registerTask,
  runWorker,
  type KnitTaskRow,
  type QueueDatabase,
} from '../../server/lib/tasks'
import { trackLocalWorker } from '../../server/lib/tasks/queue'
import { isMissingTableError } from '../../server/lib/tasks/worker'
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

const queueDb = (): QueueDatabase => t.db as unknown as QueueDatabase
const rowOf = async (id: string): Promise<KnitTaskRow> => (await t.db.select().from(knitTask).where(eq(knitTask.id, id)))[0]!
const wait = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms))

describe('leases on running tasks', () => {
  beforeEach(async () => {
    await t.db.delete(knitTask)
  })

  /** Inserts a task and claims it as `worker`; `expired` moves its lease into the past. */
  const claimed = async (worker: string, options: { maxAttempts?: number, expired?: boolean } = {}): Promise<KnitTaskRow> => {
    await insertTask(queueDb(), { name: 'test.leased', payload: {}, maxAttempts: options.maxAttempts ?? 3 })
    const row = (await claimNextTask(queueDb(), worker, 60))!
    expect(row.lockedUntil).toBeInstanceOf(Date)
    if (options.expired) await t.db.update(knitTask).set({ lockedUntil: sql`now() - interval '1 second'` }).where(eq(knitTask.id, row.id))
    return row
  }
  const sweep = (host = 'elsewhere'): Promise<number> =>
    requeueInterruptedTasks(queueDb(), { host, alive: () => true, staleBefore: new Date(Date.now() - 3_600_000) })

  it('requeues a task whose lease expired, counting the attempt', async () => {
    const live = await claimed('web-2:7:aaaa0001')
    const row = await claimed('web-2:7:aaaa0001', { expired: true })
    expect(await sweep()).toBe(1)
    expect(await rowOf(row.id)).toMatchObject({ status: 'pending', attempts: 1, lockedBy: null, lockedUntil: null, error: 'Worker stopped while running (attempt 1 of 3)' })
    expect((await rowOf(live.id)).status).toBe('running')
  })

  it('fails a task whose lease expired on its last attempt', async () => {
    const row = await claimed('web-2:7:aaaa0001', { maxAttempts: 1, expired: true })
    expect(await sweep()).toBe(1)
    const after = await rowOf(row.id)
    expect(after).toMatchObject({ status: 'failed', error: 'Worker stopped while running (attempt 1 of 1)' })
    expect(after.finishedAt).toBeInstanceOf(Date)
  })

  it('a worker that lost its lease can neither renew, complete nor fail the task', async () => {
    const first = await claimed('web-2:7:aaaa0001', { expired: true })
    await sweep()
    const second = (await claimNextTask(queueDb(), 'web-3:9:bbbb0002', 60))!
    expect(second.id).toBe(first.id)
    expect(await renewTaskLease(queueDb(), first, 60)).toBe(false)
    expect(await completeTask(queueDb(), first, { late: true })).toBeNull()
    expect(await failTask(queueDb(), first, 'late failure', 1)).toBeNull()
    expect(await rowOf(first.id)).toMatchObject({ status: 'running', lockedBy: 'web-3:9:bbbb0002', result: null })
    expect(await renewTaskLease(queueDb(), second, 60)).toBe(true)
    expect(await completeTask(queueDb(), second, { ok: 1 })).toMatchObject({ status: 'succeeded', result: { ok: 1 } })
  })

  it('a restarted process with the same pid (pid 1 in a container) requeues its predecessor\'s tasks at once', async () => {
    const host = hostname()
    const before = await claimed(`${host}:${process.pid}:dead0001`) // lease still valid
    const legacy = await claimed(`${host}:${process.pid}`) // the format before 0.7.1
    const ours = await claimed(`${host}:${process.pid}:5e1f0001`)
    const untrack = trackLocalWorker(`${host}:${process.pid}:5e1f0001`)
    try {
      expect(await sweep(host)).toBe(2)
    }
    finally {
      untrack()
    }
    expect((await rowOf(before.id)).status).toBe('pending')
    expect((await rowOf(legacy.id)).status).toBe('pending')
    expect((await rowOf(ours.id)).status).toBe('running')
  })

  it('rows without a lease (claimed before 0.7.1) fall back to startedAt + staleAfter', async () => {
    const fresh = await claimed('web-2:7:aaaa0001')
    const old = await claimed('web-2:7:aaaa0001')
    await t.db.update(knitTask).set({ lockedUntil: null }).where(eq(knitTask.id, fresh.id))
    await t.db.update(knitTask).set({ lockedUntil: null, startedAt: new Date(Date.now() - 7_200_000) }).where(eq(knitTask.id, old.id))
    expect(await sweep()).toBe(1)
    expect((await rowOf(fresh.id)).status).toBe('running')
    expect((await rowOf(old.id)).status).toBe('pending')
  })
})

describe('the worker', () => {
  let slowAborted: boolean | undefined
  const slowFinished: string[] = []

  beforeAll(() => {
    configureTasks({ backend: 'database', db: queueDb, maxAttempts: 1, retryDelay: 1, log: () => {} })
    registerTask(defineTask({
      name: 'test.slow',
      timeout: 0.05,
      async run(_payload, ctx) {
        await wait(300)
        slowAborted = ctx.signal.aborted
        slowFinished.push('late')
        return 'late result'
      },
    }))
    registerTask(defineTask({
      name: 'test.long',
      async run() {
        await wait(1_500)
        return 'done'
      },
    }))
  })
  afterAll(() => {
    configureTasks({ backend: 'immediate', db: queueDb, maxAttempts: 1, retryDelay: 1, log: () => {} })
  })
  beforeEach(async () => {
    await t.db.delete(knitTask)
  })

  const burst = (extra: Partial<Parameters<typeof runWorker>[0]> = {}): ReturnType<typeof runWorker> =>
    runWorker({ db: queueDb(), burst: true, schedule: false, log: () => {}, ...extra })

  it('puts an unknown task back without using an attempt, then fails it after the grace period', async () => {
    const row = await insertTask(queueDb(), { name: 'test.from-the-next-deploy', payload: {}, maxAttempts: 3 })
    const stats = await burst()
    expect(stats.failed).toBe(0)
    const deferred = await rowOf(row.id)
    expect(deferred).toMatchObject({ status: 'pending', attempts: 0, lockedBy: null })
    expect(deferred.error).toContain('Unknown task "test.from-the-next-deploy"')
    expect(deferred.runAt.getTime()).toBeGreaterThan(Date.now() + 50_000)

    // An hour later, still unknown: failed for good.
    // Due a second ago, not "now": a database server's clock may be a little behind this process's.
    await t.db.update(knitTask).set({ runAt: new Date(Date.now() - 1000), createdAt: new Date(Date.now() - 3_700_000) }).where(eq(knitTask.id, row.id))
    expect((await burst()).failed).toBe(1)
    const failed = await rowOf(row.id)
    expect(failed.status).toBe('failed')
    expect(failed.error).toContain('Gave up 60 minutes after it was enqueued')
  })

  it('fails an attempt that runs past the task\'s timeout and ignores its late result', async () => {
    slowAborted = undefined
    slowFinished.length = 0
    const row = await insertTask(queueDb(), { name: 'test.slow', payload: {}, maxAttempts: 1 })
    const started = Date.now()
    const stats = await burst()
    expect(Date.now() - started).toBeLessThan(280)
    expect(stats).toMatchObject({ failed: 1, succeeded: 0 })
    await wait(350)
    expect(slowFinished).toEqual(['late'])
    expect(slowAborted).toBe(true)
    const after = await rowOf(row.id)
    expect(after).toMatchObject({ status: 'failed', result: null })
    expect(after.error).toContain('Timed out after 0.05 s (attempt 1 of 1)')
  })

  it('renews the lease while a task runs, so other workers\' sweeps leave it alone', async () => {
    const row = await insertTask(queueDb(), { name: 'test.long', payload: {}, maxAttempts: 1 })
    const running = burst({ leaseDuration: 1 })
    await wait(1_200) // past the first lease: only the heartbeat keeps it
    expect(await requeueInterruptedTasks(queueDb(), { host: 'elsewhere', alive: () => true, staleBefore: new Date(0) })).toBe(0)
    expect((await running).succeeded).toBe(1)
    expect((await rowOf(row.id)).status).toBe('succeeded')
  })

  it('claims a scheduled run and enqueues it in one transaction', async () => {
    registerTask(defineTask({ name: 'test.scheduled-db', schedule: '* * * * *', run: () => 'ok' }))
    registerTask(defineTask({ name: 'test.scheduled-broken', schedule: '* * * * *', schedulePayload: { big: 1n }, run: () => 'never' }))
    const start = new Date('2026-12-02T08:00:30Z')
    const now = new Date('2026-12-02T08:01:30Z')
    const [a, b] = [createScheduler(start), createScheduler(start)]
    const due = [...await a.tick(now), ...await b.tick(now)]
    expect(due.filter(n => n === 'test.scheduled-db')).toHaveLength(1)
    expect(due).not.toContain('test.scheduled-broken')
    const rows = await t.db.select().from(knitTask)
    expect(rows.filter(r => r.name === 'test.scheduled-db')).toHaveLength(1)
    expect(rows.filter(r => r.name === 'test.scheduled-broken')).toHaveLength(0)
    // The failed insert rolled the claim back, so a later tick can still enqueue that run.
    const claims = await t.db.select().from(knitTaskSchedule).where(eq(knitTaskSchedule.name, 'test.scheduled-broken'))
    expect(claims).toHaveLength(0)
  })

  it('falls back to "every process enqueues" only when the schedule table is missing', () => {
    expect(isMissingTableError({ code: '42P01' })).toBe(true)
    expect(isMissingTableError(new Error('Failed query', { cause: Object.assign(new Error('relation "knit_task_schedule" does not exist'), { code: '42P01' }) }))).toBe(true)
    expect(isMissingTableError(new Error('connection terminated'))).toBe(false)
    expect(isMissingTableError({ code: '40001' })).toBe(false)
  })
})
