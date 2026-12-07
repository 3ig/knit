import { randomBytes } from 'node:crypto'
import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createStorage } from 'unstorage'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { MultipartError, multipartBoundary, parseMultipart } from '../../server/lib/multipart'
import { createFileStorage, deleteFile, openFile, readFile, saveFile, saveFileStream } from '../../server/lib/storage'
import { parseRange } from '../../server/lib/storage/range'
import { S3_PART_SIZE, s3ByteStore } from '../../server/lib/storage/streams'

async function* chunked(data: Uint8Array, size: number): AsyncGenerator<Uint8Array> {
  for (let i = 0; i < data.byteLength; i += size) yield data.subarray(i, i + size)
}

async function* failingAfter(data: Uint8Array, error: Error): AsyncGenerator<Uint8Array> {
  yield data
  throw error
}

async function bytesOf(stream: ReadableStream<Uint8Array>): Promise<Buffer> {
  return Buffer.from(await new Response(stream).arrayBuffer())
}

const BOUNDARY = '----knit-test-boundary'
function multipartBody(parts: { name: string, filename?: string, type?: string, data: Uint8Array | string }[]): Buffer {
  const pieces: Buffer[] = [Buffer.from('preamble to ignore\r\n')]
  for (const part of parts) {
    const disposition = `form-data; name="${part.name}"${part.filename !== undefined ? `; filename="${part.filename}"` : ''}`
    pieces.push(Buffer.from(`--${BOUNDARY}\r\nContent-Disposition: ${disposition}\r\n${part.type ? `Content-Type: ${part.type}\r\n` : ''}\r\n`))
    pieces.push(Buffer.from(part.data))
    pieces.push(Buffer.from('\r\n'))
  }
  pieces.push(Buffer.from(`--${BOUNDARY}--\r\nepilogue`))
  return Buffer.concat(pieces)
}

async function collect(source: AsyncIterable<Uint8Array>, boundary = BOUNDARY) {
  const parts: { name: string, filename?: string, type?: string, data: Buffer }[] = []
  for await (const part of parseMultipart(source, boundary)) {
    const chunks: Uint8Array[] = []
    for await (const chunk of part.body) chunks.push(chunk)
    parts.push({ name: part.name, filename: part.filename, type: part.type, data: Buffer.concat(chunks) })
  }
  return parts
}

describe('parseMultipart', () => {
  // Bytes that look like a boundary but aren't one, and CRLFs, inside the file.
  const tricky = Buffer.concat([randomBytes(5000), Buffer.from(`\r\n--${BOUNDARY.slice(0, -1)}x\r\n\r\n`), randomBytes(3000)])
  const body = multipartBody([
    { name: 'title', data: 'Hello' },
    { name: 'file', filename: 'a.bin', type: 'application/octet-stream', data: tricky },
    { name: 'file', filename: 'empty.txt', type: 'text/plain', data: '' },
  ])

  it('reads fields and files, whatever the chunk size', async () => {
    for (const size of [1, 2, 3, 7, 64, 1000, 4096, body.length]) {
      const parts = await collect(chunked(body, size))
      expect(parts.map(p => [p.name, p.filename, p.type]), `chunk size ${size}`).toEqual([
        ['title', undefined, undefined],
        ['file', 'a.bin', 'application/octet-stream'],
        ['file', 'empty.txt', 'text/plain'],
      ])
      expect(parts[0]!.data.toString()).toBe('Hello')
      expect(parts[1]!.data.equals(tricky), `chunk size ${size}`).toBe(true)
      expect(parts[2]!.data.length).toBe(0)
    }
  })

  it('skips the body of a part the caller does not read', async () => {
    const names: string[] = []
    for await (const part of parseMultipart(chunked(body, 100), BOUNDARY)) names.push(part.name)
    expect(names).toEqual(['title', 'file', 'file'])
  })

  it('refuses a body cut short', async () => {
    await expect(collect(chunked(body.subarray(0, body.length - 40), 50))).rejects.toBeInstanceOf(MultipartError)
  })

  it('reads the boundary and file names', () => {
    expect(multipartBoundary(`multipart/form-data; boundary=${BOUNDARY}`)).toBe(BOUNDARY)
    expect(multipartBoundary('multipart/form-data; boundary="a b"')).toBe('a b')
    expect(multipartBoundary('application/json')).toBeNull()
    expect(multipartBoundary('multipart/form-data')).toBeNull()
  })

  it('decodes RFC 5987 file names', async () => {
    const raw = Buffer.from(`--${BOUNDARY}\r\nContent-Disposition: form-data; name="file"; filename="x"; filename*=UTF-8''r%C3%A9sum%C3%A9.pdf\r\n\r\nx\r\n--${BOUNDARY}--`)
    const [part] = await collect(chunked(raw, 10))
    expect(part!.filename).toBe('résumé.pdf')
  })
})

describe('parseRange', () => {
  it('reads one range', () => {
    expect(parseRange(undefined, 100)).toBeNull()
    expect(parseRange('bytes=0-9', 100)).toEqual({ start: 0, end: 9 })
    expect(parseRange('bytes=10-', 100)).toEqual({ start: 10, end: 99 })
    expect(parseRange('bytes=-4', 100)).toEqual({ start: 96, end: 99 })
    expect(parseRange('bytes=-400', 100)).toEqual({ start: 0, end: 99 })
    expect(parseRange('bytes=90-500', 100)).toEqual({ start: 90, end: 99 })
  })

  it('says when a range cannot be satisfied', () => {
    expect(parseRange('bytes=100-', 100)).toBe('unsatisfiable')
    expect(parseRange('bytes=200-300', 100)).toBe('unsatisfiable')
    expect(parseRange('bytes=-0', 100)).toBe('unsatisfiable')
    expect(parseRange('bytes=0-', 0)).toBe('unsatisfiable')
  })

  it('ignores malformed and multi-range headers', () => {
    for (const header of ['bytes=5-1', 'bytes=a-b', 'items=0-1', 'bytes=0-1,5-9', 'bytes=-', 'bytes 0-1']) {
      expect(parseRange(header, 100), header).toBeNull()
    }
  })
})

describe('fs storage streams', () => {
  let dir: string
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'knit-storage-'))
  })
  afterAll(() => rmSync(dir, { recursive: true, force: true }))

  /** Every file (not folder) under the storage folder. */
  const files = (): string[] => readdirSync(dir, { recursive: true, withFileTypes: true }).filter(e => e.isFile()).map(e => join(e.parentPath, e.name))

  it('writes a stream and reads it back, whole and in ranges', async () => {
    const storage = createFileStorage({ driver: 'fs', dir, s3: { endpoint: '', region: '', bucket: '', accessKeyId: '', secretAccessKey: '' } })
    const data = randomBytes(300_000)
    const file = await saveFileStream(storage, { stream: chunked(data, 65_536), name: 'song.wav', type: 'audio/wav', uploadedBy: 'u1' })
    expect(file).toMatchObject({ name: 'song.wav', size: data.length, type: 'audio/wav' })

    expect(Buffer.from((await readFile(storage, file.key))!.data).equals(data)).toBe(true)
    expect(await bytesOf((await openFile(storage, file.key))!.stream)).toEqual(data)
    expect(await bytesOf((await openFile(storage, file.key, { start: 0, end: 9 }))!.stream)).toEqual(data.subarray(0, 10))
    expect(await bytesOf((await openFile(storage, file.key, { start: 150_000, end: 150_099 }))!.stream)).toEqual(data.subarray(150_000, 150_100))
    expect(await bytesOf((await openFile(storage, file.key, { start: data.length - 4, end: data.length + 100 }))!.stream)).toEqual(data.subarray(-4))
    await expect(openFile(storage, file.key, { start: data.length, end: data.length })).rejects.toMatchObject({ code: 'KNIT_E1805' })

    // A web stream works as the source too, and saveFile/readFile are unchanged.
    const small = await saveFile(storage, { data: new Uint8Array([1, 2, 3]), name: 'a.bin', type: '' })
    expect(await bytesOf((await openFile(storage, small.key, { start: 1, end: 1 }))!.stream)).toEqual(Buffer.from([2]))
    const viaWeb = await saveFileStream(storage, { stream: new Blob([new Uint8Array([4, 5])]).stream(), name: 'b.bin', type: 'application/octet-stream' })
    expect(viaWeb.size).toBe(2)

    await deleteFile(storage, file.key)
    expect(await openFile(storage, file.key)).toBeNull()
  })

  it('leaves no file and no metadata when the stream fails', async () => {
    const storage = createFileStorage({ driver: 'fs', dir, s3: { endpoint: '', region: '', bucket: '', accessKeyId: '', secretAccessKey: '' } })
    const before = files()
    await expect(saveFileStream(storage, { stream: failingAfter(randomBytes(100_000), new Error('client went away')), name: 'x.bin', type: 'application/octet-stream' }))
      .rejects.toThrow('client went away')
    expect(files().filter(f => !before.includes(f))).toEqual([])
  })
})

describe('storages Knit did not open', () => {
  it('buffer through unstorage', async () => {
    const storage = createStorage()
    const data = randomBytes(1000)
    const file = await saveFileStream(storage, { stream: chunked(data, 100), name: 'a.bin', type: 'application/octet-stream' })
    expect(file.size).toBe(1000)
    expect(await bytesOf((await openFile(storage, file.key, { start: 10, end: 19 }))!.stream)).toEqual(data.subarray(10, 20))
    await expect(saveFileStream(storage, { stream: failingAfter(data, new Error('boom')), name: 'b.bin', type: '' })).rejects.toThrow('boom')
    expect((await storage.getKeys()).filter(k => k.includes('b.bin'))).toEqual([])
  })
})

/** Just enough of S3 for the byte store: objects, ranged GETs, multipart uploads. */
function fakeS3() {
  const objects = new Map<string, { data: Buffer, type: string }>()
  const uploads = new Map<string, { key: string, type: string, parts: Map<number, Buffer> }>()
  const log: { method: string, path: string, bytes: number }[] = []
  let failPart = 0
  const server = createServer(async (req, res) => {
    const chunks: Buffer[] = []
    for await (const chunk of req) chunks.push(chunk as Buffer)
    const body = Buffer.concat(chunks)
    const url = new URL(req.url!, 'http://s3')
    const key = decodeURIComponent(url.pathname.replace(/^\/bucket\//, ''))
    log.push({ method: req.method!, path: url.pathname + url.search, bytes: body.length })
    const q = url.searchParams
    if (req.method === 'POST' && q.has('uploads')) {
      const id = `up-${uploads.size + 1}`
      uploads.set(id, { key, type: String(req.headers['content-type']), parts: new Map() })
      return res.end(`<InitiateMultipartUploadResult><UploadId>${id}</UploadId></InitiateMultipartUploadResult>`)
    }
    if (req.method === 'PUT' && q.has('partNumber')) {
      const n = Number(q.get('partNumber'))
      if (failPart === n) {
        res.statusCode = 500
        return res.end('<Error>InternalError</Error>')
      }
      uploads.get(q.get('uploadId')!)!.parts.set(n, body)
      res.setHeader('etag', `"p${n}"`)
      return res.end()
    }
    if (req.method === 'POST' && q.has('uploadId')) {
      const upload = uploads.get(q.get('uploadId')!)!
      const numbers = [...body.toString().matchAll(/<PartNumber>(\d+)<\/PartNumber>/g)].map(m => Number(m[1]))
      objects.set(upload.key, { data: Buffer.concat(numbers.map(n => upload.parts.get(n)!)), type: upload.type })
      uploads.delete(q.get('uploadId')!)
      return res.end('<CompleteMultipartUploadResult/>')
    }
    if (req.method === 'DELETE' && q.has('uploadId')) {
      uploads.delete(q.get('uploadId')!)
      res.statusCode = 204
      return res.end()
    }
    if (req.method === 'PUT') {
      objects.set(key, { data: body, type: String(req.headers['content-type']) })
      return res.end()
    }
    if (req.method === 'DELETE') {
      objects.delete(key)
      res.statusCode = 204
      return res.end()
    }
    const object = objects.get(key)
    if (!object) {
      res.statusCode = 404
      return res.end()
    }
    const range = /bytes=(\d+)-(\d+)/.exec(String(req.headers.range ?? ''))
    if (range) {
      res.statusCode = 206
      return res.end(object.data.subarray(Number(range[1]), Number(range[2]) + 1))
    }
    res.end(object.data)
  })
  return { server, objects, uploads, log, failOnPart: (n: number) => { failPart = n } }
}

describe('s3 storage streams', () => {
  const s3 = fakeS3()
  let endpoint: string
  beforeAll(async () => {
    await new Promise<void>(resolve => s3.server.listen(0, '127.0.0.1', resolve))
    endpoint = `http://127.0.0.1:${(s3.server.address() as AddressInfo).port}`
  })
  afterAll(() => new Promise<void>(resolve => s3.server.close(() => resolve())))
  const settings = () => ({ endpoint, region: 'auto', bucket: 'bucket', accessKeyId: 'test', secretAccessKey: 'test' })

  it('sends a small file in one PUT and reads ranges back', async () => {
    const store = s3ByteStore(settings())
    const data = randomBytes(1000)
    expect(await store.write('2026/12/a/small.bin', chunked(data, 100), 'application/octet-stream')).toBe(1000)
    expect(s3.objects.get('2026/12/a/small.bin')!.data.equals(data)).toBe(true)
    expect(await bytesOf((await store.read('2026/12/a/small.bin', { start: 996, end: 999 }))!)).toEqual(data.subarray(996))
    expect(await store.read('2026/12/a/missing.bin')).toBeNull()
  })

  it('streams a large file as a multipart upload, one part in memory at a time', async () => {
    const store = s3ByteStore(settings())
    const data = randomBytes(S3_PART_SIZE * 2 + 12_345)
    s3.log.length = 0
    expect(await store.write('2026/12/b/big.wav', chunked(data, 65_536), 'audio/wav')).toBe(data.length)
    expect(s3.objects.get('2026/12/b/big.wav')).toMatchObject({ type: 'audio/wav' })
    expect(s3.objects.get('2026/12/b/big.wav')!.data.equals(data)).toBe(true)
    const parts = s3.log.filter(l => l.path.includes('partNumber'))
    expect(parts.map(p => p.bytes)).toEqual([S3_PART_SIZE, S3_PART_SIZE, 12_345])
  })

  it('aborts the upload when the stream or a part fails', async () => {
    const store = s3ByteStore(settings())
    await expect(store.write('2026/12/c/x.bin', failingAfter(randomBytes(S3_PART_SIZE + 10), new Error('client went away')), 'application/octet-stream')).rejects.toThrow('client went away')
    s3.failOnPart(2)
    await expect(store.write('2026/12/c/y.bin', chunked(randomBytes(S3_PART_SIZE * 2 + 1), 1 << 20), 'application/octet-stream')).rejects.toThrow(/500/)
    s3.failOnPart(0)
    expect(s3.uploads.size).toBe(0)
    expect([...s3.objects.keys()].filter(k => k.startsWith('2026/12/c/'))).toEqual([])
  })
})
