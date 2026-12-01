/**
 * End-to-end: request body limits (declared and chunked, uploads included) and the first-admin
 * setup under concurrent requests.
 */
import { randomBytes } from 'node:crypto'
import { mkdtempSync } from 'node:fs'
import { request } from 'node:http'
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
  NUXT_KNIT_SECURITY_MAX_BODY_SIZE: '2048',
  NUXT_KNIT_STORAGE_MAX_SIZE: '4096',
})

await setup({
  rootDir: fileURLToPath(new URL('../../../../apps/web', import.meta.url)),
  server: true,
  browser: false,
})

/**
 * Sends `parts` as a chunked body (no Content-Length), one part per write and paced, the way a
 * slow client uploads, and resolves with the status as soon as the server answers.
 */
function sendChunked(path: string, headers: Record<string, string>, parts: Buffer[]): Promise<number> {
  return new Promise((resolve, reject) => {
    const req = request(new URL(url(path)), { method: 'POST', headers: { ...headers, 'transfer-encoding': 'chunked' } }, (res) => {
      res.resume()
      resolve(res.statusCode ?? 0)
      req.destroy()
    })
    req.on('error', reject)
    let i = 0
    const write = (): void => {
      if (req.destroyed) return
      if (i >= parts.length) {
        req.end()
        return
      }
      req.write(parts[i++]!, () => setTimeout(write, 1))
    }
    write()
  })
}

const ADMIN = { name: 'Ada', email: 'ada@example.com', password: 'correct-horse-battery' }

describe('request limits', () => {
  let admin: TestClient
  let adminEmail = ''
  beforeAll(() => {
    admin = createTestClient(url('/'))
  })

  it('creates exactly one admin when setup requests race', async () => {
    const results = await Promise.all(['a', 'b', 'c', 'd'].map(n => admin.post('/api/_knit/setup', { ...ADMIN, email: `${n}@example.com` })))
    expect(results.map(r => r.status).sort()).toEqual([201, 403, 403, 403])
    adminEmail = `${['a', 'b', 'c', 'd'][results.findIndex(r => r.status === 201)]}@example.com`
  })

  it('refuses a declared body over the limit', async () => {
    const res = await fetch(url('/api/auth/sign-in/email'), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'x@example.com', password: 'p'.repeat(4096) }),
    })
    expect(res.status).toBe(413)
  })

  it('cuts off a chunked body over the limit', async () => {
    const parts = Array.from({ length: 2048 }, () => Buffer.alloc(1024, 'a'))
    expect(await sendChunked('/api/auth/sign-in/email', { 'content-type': 'application/json' }, parts)).toBe(413)
  })

  it('passes a small chunked body through to the handler', async () => {
    const body = Buffer.from(JSON.stringify({ email: 'nobody@example.com', password: 'wrong-password-123' }))
    expect(await sendChunked('/api/auth/sign-in/email', { 'content-type': 'application/json' }, [body.subarray(0, 10), body.subarray(10)])).toBe(401)
  })

  it('cuts off a chunked upload over the storage limit, and accepts a small one', async () => {
    const signedIn = createTestClient(url('/'))
    await signedIn.signIn(adminEmail, ADMIN.password)
    const boundary = 'knitboundary'
    const head = Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="a.txt"\r\nContent-Type: text/plain\r\n\r\n`)
    const tail = Buffer.from(`\r\n--${boundary}--\r\n`)
    const headers = { 'content-type': `multipart/form-data; boundary=${boundary}`, 'cookie': signedIn.cookies, 'origin': new URL(url('/')).origin }
    const big = [head, ...Array.from({ length: 1024 }, () => Buffer.alloc(1024, 'x')), tail]
    expect(await sendChunked('/api/_knit/files', headers, big)).toBe(413)
    expect(await sendChunked('/api/_knit/files', headers, [head, Buffer.from('hello'), tail])).toBe(201)
  })
})
