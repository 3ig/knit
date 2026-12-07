/**
 * End-to-end: uploads stream to storage without holding the file in memory, refused uploads
 * leave nothing behind, and stored files are streamed back with Range support.
 */
import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdtempSync, readdirSync } from 'node:fs'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { setup, url, useTestContext } from '@nuxt/test-utils/e2e'
import { beforeAll, describe, expect, it } from 'vitest'
import { createTestClient, type TestClient } from '../../testing'

const MAX_SIZE = 80 * 1024 * 1024
const STORAGE_DIR = mkdtempSync(join(tmpdir(), 'knit-e2e-files-'))

Object.assign(process.env, {
  NUXT_KNIT_DATA_DIR: 'memory://',
  NUXT_KNIT_AUTO_MIGRATE: 'always',
  NUXT_KNIT_ALLOW_SETUP: 'always',
  NUXT_BETTER_AUTH_SECRET: randomBytes(32).toString('base64'),
  NUXT_KNIT_STORAGE_DIR: STORAGE_DIR,
  NUXT_KNIT_STORAGE_MAX_SIZE: String(MAX_SIZE),
  NUXT_KNIT_STORAGE_ALLOWED_TYPES: 'audio/*,text/plain',
})

await setup({
  rootDir: fileURLToPath(new URL('../../../../apps/web', import.meta.url)),
  server: true,
  browser: false,
})

const ADMIN = { name: 'Ada', email: 'ada@example.com', password: 'correct-horse-battery' }
const BOUNDARY = 'knit-e2e-boundary'

const partHead = (filename: string, type: string): Buffer =>
  Buffer.from(`--${BOUNDARY}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: ${type}\r\n\r\n`)
const CLOSE = Buffer.from(`\r\n--${BOUNDARY}--\r\n`)
const SEPARATOR = Buffer.from('\r\n')

/** Stored files (not folders, not metadata) under the storage folder. */
const storedFiles = (): string[] => readdirSync(STORAGE_DIR, { recursive: true, withFileTypes: true })
  .filter(e => e.isFile() && !join(e.parentPath, e.name).includes(`${STORAGE_DIR}/_meta`))
  .map(e => join(e.parentPath, e.name))
const metaFiles = (): string[] => readdirSync(STORAGE_DIR, { recursive: true, withFileTypes: true })
  .filter(e => e.isFile() && join(e.parentPath, e.name).includes(`${STORAGE_DIR}/_meta`))
  .map(e => join(e.parentPath, e.name))

/** Resident memory of the server process, in bytes. */
function serverRss(): number {
  const pid = useTestContext().serverProcess?.pid
  if (!pid) throw new Error('No server process')
  return Number(execFileSync('ps', ['-o', 'rss=', '-p', String(pid)]).toString().trim()) * 1024
}

/**
 * Posts `chunks` to the upload endpoint, either with a declared length or chunked, a piece at a
 * time with backpressure (the way a browser streams a file), and resolves with the response.
 */
function post(headers: Record<string, string>, chunks: Buffer[], options: { chunked?: boolean, length?: number } = {}): Promise<{ status: number, body: string }> {
  return new Promise((resolve, reject) => {
    const sizes = options.length ?? (options.chunked ? undefined : [...chunks].reduce((n, c) => n + c.length, 0))
    const req = request(new URL(url('/api/_knit/files')), {
      method: 'POST',
      headers: { ...headers, 'content-type': `multipart/form-data; boundary=${BOUNDARY}`, ...(sizes === undefined ? { 'transfer-encoding': 'chunked' } : { 'content-length': String(sizes) }) },
    }, (res) => {
      const body: Buffer[] = []
      res.on('data', (c: Buffer) => body.push(c))
      res.on('end', () => {
        resolve({ status: res.statusCode ?? 0, body: Buffer.concat(body).toString() })
        req.destroy()
      })
    })
    // The server may answer (and close) before the whole body is sent.
    req.on('error', (error) => {
      if (!req.writableEnded) return
      reject(error)
    })
    const iterator = chunks[Symbol.iterator]()
    const write = (): void => {
      while (!req.destroyed) {
        const next = iterator.next()
        if (next.done) {
          req.end()
          return
        }
        if (!req.write(next.value)) {
          req.once('drain', write)
          return
        }
      }
    }
    write()
  })
}

/** `size` bytes of a recognisable pattern, produced 1 MiB at a time (never held whole). */
function* pattern(size: number): Generator<Buffer> {
  const block = Buffer.alloc(1024 * 1024)
  for (let i = 0; i < block.length; i++) block[i] = (i * 31 + 7) & 0xFF
  for (let sent = 0; sent < size; sent += block.length) yield block.subarray(0, Math.min(block.length, size - sent))
}
const patternByte = (offset: number): number => ((offset % (1024 * 1024)) * 31 + 7) & 0xFF

describe('file uploads and serving', () => {
  let admin: TestClient
  let headers: Record<string, string>
  let stored: { key: string, size: number }
  const SIZE = 70 * 1024 * 1024

  beforeAll(async () => {
    admin = createTestClient(url('/'))
    expect((await admin.post('/api/_knit/setup', ADMIN)).status).toBe(201)
    await admin.signIn(ADMIN.email, ADMIN.password)
    headers = { cookie: admin.cookies, origin: new URL(url('/')).origin }
    // Warm up the route (lazy chunks, storage folder) before measuring.
    const warm = await post(headers, [partHead('warm.txt', 'text/plain'), Buffer.from('warm'), CLOSE])
    expect(warm.status).toBe(201)
  })

  it('uploads a 70 MB file without the server holding it in memory', async () => {
    if (global.gc) global.gc()
    const before = serverRss()
    let peak = before
    const sampler = setInterval(() => {
      try {
        peak = Math.max(peak, serverRss())
      }
      catch {
        // The process may be between samples; the next one counts.
      }
    }, 50)
    const res = await post(headers, [partHead('take.wav', 'audio/wav'), ...pattern(SIZE), CLOSE]).finally(() => clearInterval(sampler))
    peak = Math.max(peak, serverRss())
    expect(res.status, res.body).toBe(201)
    const { files } = JSON.parse(res.body) as { files: { key: string, name: string, size: number, type: string }[] }
    expect(files).toEqual([expect.objectContaining({ name: 'take.wav', size: SIZE, type: 'audio/wav' })])
    stored = files[0]!
    const growth = peak - before
    // Before streaming, one 70 MB upload grew the process by more than 1 GB. Now what grows is
    // the request chunks waiting for the garbage collector: about 0 MB on macOS, about 35 MB on
    // Linux, whatever the file's size.
    expect(growth, `grew by ${Math.round(growth / 1024 / 1024)} MB`).toBeLessThan(64 * 1024 * 1024)
  }, 120_000)

  it('serves the stored file byte for byte, whole and in ranges', async () => {
    const path = `/api/_knit/files/${stored.key}`
    const whole = await fetch(url(path))
    expect(whole.status).toBe(200)
    expect(whole.headers.get('accept-ranges')).toBe('bytes')
    expect(whole.headers.get('content-length')).toBe(String(SIZE))
    expect(whole.headers.get('content-type')).toBe('audio/wav')
    expect(whole.headers.get('cache-control')).toBe('public, max-age=31536000, immutable')
    const body = Buffer.from(await whole.arrayBuffer())
    expect(body.length).toBe(SIZE)
    let offset = 0
    for (const block of pattern(SIZE)) {
      expect(body.subarray(offset, offset + block.length).equals(block)).toBe(true)
      offset += block.length
    }

    const range = async (header: string) => fetch(url(path), { headers: { range: header } })
    const start = await range('bytes=0-9')
    expect(start.status).toBe(206)
    expect(start.headers.get('content-range')).toBe(`bytes 0-9/${SIZE}`)
    expect([...Buffer.from(await start.arrayBuffer())]).toEqual(Array.from({ length: 10 }, (_, i) => patternByte(i)))

    const middle = await range('bytes=35000000-35000099')
    expect(middle.status).toBe(206)
    expect(middle.headers.get('content-length')).toBe('100')
    expect([...Buffer.from(await middle.arrayBuffer())]).toEqual(Array.from({ length: 100 }, (_, i) => patternByte(35_000_000 + i)))

    const end = await range('bytes=-4')
    expect(end.status).toBe(206)
    expect(end.headers.get('content-range')).toBe(`bytes ${SIZE - 4}-${SIZE - 1}/${SIZE}`)
    expect([...Buffer.from(await end.arrayBuffer())]).toEqual(Array.from({ length: 4 }, (_, i) => patternByte(SIZE - 4 + i)))

    const open = await range(`bytes=${SIZE - 2}-`)
    expect(open.status).toBe(206)
    expect(Buffer.from(await open.arrayBuffer()).length).toBe(2)

    const past = await range(`bytes=${SIZE}-`)
    expect(past.status).toBe(416)
    expect(past.headers.get('content-range')).toBe(`bytes */${SIZE}`)

    // A malformed or multi-range header gets the whole file.
    const multi = await range('bytes=0-1,5-6')
    expect(multi.status).toBe(200)
    expect(multi.headers.get('content-length')).toBe(String(SIZE))
    await multi.body?.cancel()
  }, 120_000)

  it('stores several files of one request in upload order', async () => {
    const res = await post(headers, [
      partHead('one.txt', 'text/plain'), Buffer.from('one'), SEPARATOR,
      Buffer.from(`--${BOUNDARY}\r\nContent-Disposition: form-data; name="note"\r\n\r\nignored`), SEPARATOR,
      partHead('two.txt', 'text/plain'), Buffer.from('two'), CLOSE,
    ])
    expect(res.status).toBe(201)
    const { files } = JSON.parse(res.body) as { files: { key: string, name: string }[] }
    expect(files.map(f => f.name)).toEqual(['one.txt', 'two.txt'])
    expect(await (await fetch(url(`/api/_knit/files/${files[1]!.key}`))).text()).toBe('two')
  })

  it('publishes the upload limits', async () => {
    const res = await fetch(url('/api/_knit/files/_limits'))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ maxSize: MAX_SIZE, allowedTypes: ['audio/*', 'text/plain'] })
  })

  it('refuses uploads and leaves nothing in storage', async () => {
    const before = { files: storedFiles(), meta: metaFiles() }

    // Signed out.
    const anonymous = await post({ origin: headers.origin! }, [partHead('a.txt', 'text/plain'), Buffer.from('a'), CLOSE])
    expect(anonymous.status).toBe(401)

    // No `file` field.
    const empty = await post(headers, [Buffer.from(`--${BOUNDARY}\r\nContent-Disposition: form-data; name="note"\r\n\r\nx`), CLOSE])
    expect(empty.status).toBe(400)

    // A type that is not allowed, after a file that was: neither stays.
    const type = await post(headers, [partHead('ok.txt', 'text/plain'), Buffer.from('ok'), SEPARATOR, partHead('x.pdf', 'application/pdf'), Buffer.from('%PDF'), CLOSE])
    expect(type.status).toBe(415)

    // A declared Content-Length over the limit is refused before the body is read.
    const declared = await post(headers, [partHead('big.wav', 'audio/wav'), Buffer.alloc(1024)], { length: MAX_SIZE + 1024 * 1024 })
    expect(declared.status).toBe(413)

    // A chunked body is cut off while it streams, after a small file was already stored.
    const chunked = await post(headers, [partHead('first.txt', 'text/plain'), Buffer.from('first'), SEPARATOR, partHead('big.wav', 'audio/wav'), ...pattern(MAX_SIZE + 1024 * 1024), CLOSE], { chunked: true })
    expect(chunked.status).toBe(413)

    expect(storedFiles()).toEqual(before.files)
    expect(metaFiles()).toEqual(before.meta)
  }, 120_000)
})
