import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { clearOutbox, configureMail, defineMailTemplate, getOutbox, queueMail, sendMailTask, type MailSettings } from '../../server/lib/mail'
import { configureTasks, knitTask, registerTask, runWorker, type QueueDatabase } from '../../server/lib/tasks'
import { createTestDatabase, type TestDatabase } from '../../testing'
import { schema } from './fixtures'

let t: TestDatabase<typeof schema>
const queueDb = (): QueueDatabase => t.db as unknown as QueueDatabase
const message = { to: 'ada@example.com', subject: 'Reset your password', text: 'Open https://example.com/reset?token=secret-token' }

let failing = 0
const sent: string[] = []
const flaky: MailSettings = {
  defaultFrom: 'Knit <knit@example.com>',
  mailers: {
    default: {
      backend: 'custom',
      async send(mail) {
        if (failing > 0) {
          failing--
          throw new Error('SMTP is down')
        }
        sent.push(mail.subject)
      },
    },
  },
}
const burst = (): ReturnType<typeof runWorker> => runWorker({ db: queueDb(), burst: true, schedule: false, log: () => {} })
const tasks = (): Promise<(typeof knitTask.$inferSelect)[]> => t.db.select().from(knitTask).where(eq(knitTask.name, 'knit.send-mail'))

beforeAll(async () => {
  t = await createTestDatabase({ schema })
  registerTask(sendMailTask)
})
afterAll(async () => {
  configureMail({ defaultFrom: 'Knit <webmaster@localhost>', mailers: { default: { backend: 'console' } } })
  await t.close()
})
beforeEach(async () => {
  await t.db.delete(knitTask)
  clearOutbox()
  sent.length = 0
  failing = 0
})

describe('queueMail on the immediate backend', () => {
  beforeAll(() => {
    configureTasks({ backend: 'immediate', db: queueDb, maxAttempts: 1, retryDelay: 1, log: () => {} })
  })

  it('sends at once', async () => {
    configureMail({ defaultFrom: 'Knit <knit@example.com>', mailers: { default: { backend: 'memory' } } })
    await queueMail(message)
    expect(getOutbox().map(m => m.subject)).toEqual(['Reset your password'])
  })

  it('does not throw when the mailer fails', async () => {
    configureMail(flaky)
    failing = 1
    await expect(queueMail(message)).resolves.toBeUndefined()
    expect(sent).toEqual([])
  })

  it('still refuses a message without a recipient', async () => {
    await expect(queueMail({ ...message, to: [] })).rejects.toThrow(/KNIT_E1802|recipient/)
  })

  it('templates queue too', async () => {
    configureMail({ defaultFrom: 'Knit <knit@example.com>', mailers: { default: { backend: 'memory' } } })
    const welcome = defineMailTemplate<{ name: string }>({ subject: p => `Welcome, ${p.name}`, text: p => `Hi ${p.name}` })
    await welcome.queue('ada@example.com', { name: 'Ada' })
    expect(getOutbox()[0]).toMatchObject({ subject: 'Welcome, Ada', to: ['ada@example.com'] })
  })
})

describe('queueMail on the database backend', () => {
  beforeAll(() => {
    configureTasks({ backend: 'database', db: queueDb, maxAttempts: 1, retryDelay: 0, log: () => {} })
  })
  afterAll(() => {
    configureTasks({ backend: 'immediate', db: queueDb, maxAttempts: 1, retryDelay: 1, log: () => {} })
  })

  it('stores a task, and the worker sends it and empties the payload', async () => {
    configureMail(flaky)
    await queueMail(message)
    expect(sent).toEqual([])
    const [row] = await tasks()
    expect(row).toMatchObject({ status: 'pending', maxAttempts: 5 })

    expect(await burst()).toMatchObject({ succeeded: 1 })
    expect(sent).toEqual(['Reset your password'])
    const [done] = await tasks()
    expect(done).toMatchObject({ status: 'succeeded', payload: {} })
  })

  it('retries after the mailer fails', async () => {
    configureMail(flaky)
    failing = 1
    await queueMail(message)
    expect(await burst()).toMatchObject({ retried: 1 })
    const [waiting] = await tasks()
    expect(waiting).toMatchObject({ status: 'pending', attempts: 1 })
    expect(waiting!.error).toContain('SMTP is down')
    expect((waiting!.payload as { message?: unknown }).message).toBeDefined()

    // The retry is due later; bring it forward.
    await t.db.update(knitTask).set({ runAt: new Date(Date.now() - 1000) }).where(eq(knitTask.id, waiting!.id))
    expect(await burst()).toMatchObject({ succeeded: 1 })
    expect(sent).toEqual(['Reset your password'])
  })

  it('encrypts the waiting message when a secret is set', async () => {
    configureMail({ ...flaky, queueSecret: 'a-test-secret' })
    await queueMail(message)
    const [row] = await tasks()
    expect(JSON.stringify(row!.payload)).not.toContain('secret-token')
    expect((row!.payload as { sealed?: string }).sealed).toBeTypeOf('string')

    expect(await burst()).toMatchObject({ succeeded: 1 })
    expect(sent).toEqual(['Reset your password'])

    // Another process without the secret can't read it, and says so.
    await queueMail(message)
    configureMail(flaky)
    expect(await burst()).toMatchObject({ retried: 1 })
    const failed = (await tasks()).find(r => r.status !== 'succeeded')
    expect(failed!.error).toContain('queued encrypted')
  })
})
