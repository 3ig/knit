/**
 * End-to-end: rate limits on resources, endpoints and uploads, counted in the database store.
 */
import { randomBytes } from 'node:crypto'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { setup, url } from '@nuxt/test-utils/e2e'
import { beforeAll, describe, expect, it } from 'vitest'
import { createTestClient, type TestClient } from '../../testing'

Object.assign(process.env, {
  NUXT_KNIT_DATA_DIR: 'memory://',
  NUXT_KNIT_AUTO_MIGRATE: 'always',
  NUXT_KNIT_ALLOW_SETUP: 'always',
  NUXT_BETTER_AUTH_SECRET: randomBytes(32).toString('base64'),
  NUXT_KNIT_STORAGE_DIR: mkdtempSync(join(tmpdir(), 'knit-e2e-uploads-')),
  NUXT_KNIT_RATE_LIMIT_WRITES: '3',
  NUXT_KNIT_RATE_LIMIT_UPLOADS: '2',
  NUXT_KNIT_RATE_LIMIT_READS: '5',
})

await setup({
  rootDir: fileURLToPath(new URL('../../../../apps/web', import.meta.url)),
  server: true,
  browser: false,
})

const ADMIN = { name: 'Ada', email: 'ada@example.com', password: 'correct-horse-battery' }

function upload(client: TestClient): Promise<Response> {
  const form = new FormData()
  form.append('file', new Blob(['hello'], { type: 'text/plain' }), 'a.txt')
  return fetch(url('/api/_knit/files'), { method: 'POST', body: form, headers: { cookie: client.cookies, origin: new URL(url('/')).origin } })
}

describe('rate limits', () => {
  let admin: TestClient
  beforeAll(async () => {
    admin = createTestClient(url('/'))
    expect((await admin.post('/api/_knit/setup', ADMIN)).status).toBe(201)
    await admin.signIn(ADMIN.email, ADMIN.password)
  })

  it('refuses the write after the limit with a 429 and says when to retry', async () => {
    const statuses: number[] = []
    let last: Awaited<ReturnType<TestClient['post']>> | undefined
    for (let i = 0; i < 4; i++) {
      last = await admin.post('/api/r/comments', { postId: 999_999, body: 'Hello' })
      statuses.push(last.status)
    }
    // The first three reach the resource (which refuses the unknown post); the fourth does not.
    expect(statuses.slice(0, 3).every(s => s !== 429)).toBe(true)
    expect(statuses[3]).toBe(429)
    expect(last!.data).toMatchObject({ statusCode: 429, data: { retryAfter: expect.any(Number) } })
    expect(Number(last!.headers.get('retry-after'))).toBeGreaterThan(0)
    expect(last!.headers.get('ratelimit-limit')).toBe('3')
    expect(last!.headers.get('ratelimit-remaining')).toBe('0')
  })

  it('counts another caller on its own', async () => {
    const anonymous = createTestClient(url('/'))
    const res = await anonymous.post('/api/r/comments', { postId: 999_999, body: 'Hello' })
    expect(res.status).not.toBe(429)
    expect(res.headers.get('ratelimit-remaining')).toBe('2')
  })

  it('limits reads when a read limit is set', async () => {
    const anonymous = createTestClient(url('/'))
    const statuses: number[] = []
    for (let i = 0; i < 6; i++) statuses.push((await anonymous.get('/api/r/posts')).status)
    expect(statuses).toEqual([200, 200, 200, 200, 200, 429])
  })

  it('limits uploads on their own count', async () => {
    const statuses: number[] = []
    for (let i = 0; i < 3; i++) statuses.push((await upload(admin)).status)
    expect(statuses).toEqual([201, 201, 429])
  })

  it('leaves the admin API alone', async () => {
    for (let i = 0; i < 8; i++) expect((await admin.get('/api/_admin')).status).toBe(200)
  })
})
