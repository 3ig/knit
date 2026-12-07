/**
 * Streaming access to stored bytes, beside the unstorage instance (which only reads and writes
 * whole values). `createFileStorage()` registers one for the storage it opens; storages made
 * elsewhere fall back to whole-value reads and writes.
 * @internal
 */
import { randomUUID } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import { mkdir, rename, rm, stat } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { AwsClient } from 'aws4fetch'
import type { Storage } from 'unstorage'
import { knitError } from '../../../shared/errors'

/** An inclusive byte range, as HTTP and `fs.createReadStream` count it. */
export interface ByteRange {
  /** The first byte, counted from 0. */
  start: number
  /** The last byte (inclusive). */
  end: number
}

/** A stream of bytes, as the storage functions accept it. */
export type ByteSource = ReadableStream<Uint8Array> | AsyncIterable<Uint8Array>

/** @internal */
export interface ByteStore {
  /** Writes the whole source under `key`; returns the byte count. On failure nothing is left behind. */
  write: (key: string, source: AsyncIterable<Uint8Array>, type: string) => Promise<number>
  /** The bytes of `key` (only `range` when given), or `null` when the key does not exist. */
  read: (key: string, range?: ByteRange) => Promise<ReadableStream<Uint8Array> | null>
  /** Removes `key`; a missing key is ignored. */
  remove: (key: string) => Promise<void>
}

const stores = new WeakMap<Storage, ByteStore>()

/** @internal */
export function registerByteStore(storage: Storage, store: ByteStore): Storage {
  stores.set(storage, store)
  return storage
}

/** The streaming store of a storage, or a fallback that buffers through unstorage. @internal */
export function byteStore(storage: Storage): ByteStore {
  return stores.get(storage) ?? bufferedStore(storage)
}

/** Iterates a web stream or an async iterable. Leaving early releases a web stream without cancelling it. */
export async function* chunksOf(source: ByteSource): AsyncGenerator<Uint8Array> {
  if (!(typeof ReadableStream !== 'undefined' && source instanceof ReadableStream)) {
    yield* source as AsyncIterable<Uint8Array>
    return
  }
  const reader = source.getReader()
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) return
      if (value?.byteLength) yield value
    }
  }
  finally {
    reader.releaseLock()
  }
}

function webStream(data: Uint8Array): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(controller) {
      if (data.byteLength) controller.enqueue(data)
      controller.close()
    },
  })
}

function toBytes(raw: unknown): Uint8Array {
  if (raw instanceof Uint8Array) return raw
  if (typeof raw === 'string') return new TextEncoder().encode(raw)
  return new Uint8Array(raw as ArrayBuffer)
}

/** For storages Knit did not open (a test's memory storage, a custom driver): whole values. */
function bufferedStore(storage: Storage): ByteStore {
  return {
    async write(key, source) {
      const chunks: Uint8Array[] = []
      let size = 0
      for await (const chunk of source) {
        chunks.push(chunk)
        size += chunk.byteLength
      }
      await storage.setItemRaw(key, Buffer.concat(chunks, size))
      return size
    },
    async read(key, range) {
      const raw: unknown = await storage.getItemRaw(key)
      if (raw === null || raw === undefined) return null
      const data = toBytes(raw)
      return webStream(range ? data.subarray(range.start, range.end + 1) : data)
    },
    async remove(key) {
      await storage.removeItem(key)
    },
  }
}

const isMissing = (error: unknown): boolean => (error as NodeJS.ErrnoException | undefined)?.code === 'ENOENT'

/** Files under `base`, keyed the way unstorage's fs driver keys them (`a/b/c` → `<base>/a/b/c`). */
export function fsByteStore(base: string): ByteStore {
  const root = resolve(base)
  const path = (key: string): string => {
    const file = resolve(join(root, key))
    // internal: keys are made by saveFile/saveFileStream and checked by isValidFileKey before they get here.
    if (!file.startsWith(`${root}/`) && !file.startsWith(`${root}\\`)) throw new Error(`Invalid storage key: ${key}`)
    return file
  }
  return {
    async write(key, source) {
      const target = path(key)
      // Written next to the target and renamed into place, so a failed write leaves no file.
      const partial = `${target}.${randomUUID()}.partial`
      await mkdir(dirname(target), { recursive: true })
      let size = 0
      const count = new Transform({
        transform(chunk: Buffer, _encoding, callback) {
          size += chunk.byteLength
          callback(null, chunk)
        },
      })
      try {
        await pipeline(Readable.from(source, { objectMode: false }), count, createWriteStream(partial))
        await rename(partial, target)
      }
      catch (error) {
        await rm(partial, { force: true }).catch(() => {})
        throw error
      }
      return size
    },
    async read(key, range) {
      const file = path(key)
      try {
        const info = await stat(file)
        if (!info.isFile()) return null
      }
      catch (error) {
        if (isMissing(error)) return null
        throw error
      }
      const stream = createReadStream(file, range ? { start: range.start, end: range.end } : {})
      return Readable.toWeb(stream) as unknown as ReadableStream<Uint8Array>
    },
    async remove(key) {
      await rm(path(key), { force: true })
    },
  }
}

/** A buffer as a fetch body (TypeScript's DOM types don't accept `Buffer`). */
const bodyOf = (buffer: Buffer): BodyInit => buffer as unknown as BodyInit

/** Size of each part of an S3 multipart upload (the minimum is 5 MiB; the last part may be smaller). */
export const S3_PART_SIZE = 8 * 1024 * 1024

/** What the `s3` driver needs. */
export interface S3Settings {
  endpoint: string
  region: string
  bucket: string
  accessKeyId: string
  secretAccessKey: string
}

/**
 * Objects in an S3-compatible bucket, keyed like unstorage's s3 driver (`<endpoint>/<bucket>/<key>`).
 * A write of more than one part uses a multipart upload, so at most one part is held in memory;
 * a failed write aborts the upload.
 */
export function s3ByteStore(settings: S3Settings, fetcher: typeof fetch = fetch): ByteStore {
  const client = new AwsClient({ service: 's3', region: settings.region, accessKeyId: settings.accessKeyId, secretAccessKey: settings.secretAccessKey })
  const base = `${settings.endpoint.replace(/\/$/, '')}/${settings.bucket}`
  const url = (key: string, query = ''): string => `${base}/${key.split('/').filter(Boolean).map(encodeURIComponent).join('/')}${query}`
  const send = async (target: string, init: RequestInit & { headers?: Record<string, string> }, accept: number[] = []): Promise<Response> => {
    const res = await fetcher(await client.sign(target, init))
    if (!res.ok && !accept.includes(res.status)) {
      const detail = await res.text().catch(() => '')
      throw knitError('KNIT_E1804', `S3 ${init.method ?? 'GET'} ${target}: ${res.status} ${res.statusText} ${detail}`.trim())
    }
    return res
  }

  async function* parts(source: AsyncIterable<Uint8Array>): AsyncGenerator<Buffer> {
    let held: Uint8Array[] = []
    let heldSize = 0
    for await (const chunk of source) {
      let rest = chunk
      while (heldSize + rest.byteLength >= S3_PART_SIZE) {
        const take = S3_PART_SIZE - heldSize
        held.push(rest.subarray(0, take))
        yield Buffer.concat(held, S3_PART_SIZE)
        held = []
        heldSize = 0
        rest = rest.subarray(take)
      }
      if (rest.byteLength) {
        held.push(rest)
        heldSize += rest.byteLength
      }
    }
    yield Buffer.concat(held, heldSize)
  }

  return {
    async write(key, source, type) {
      const target = url(key)
      const iterator = parts(source)
      const first = await iterator.next()
      const firstPart = first.done ? Buffer.alloc(0) : first.value
      const second = await iterator.next()
      if (second.done || !second.value.byteLength) {
        // One part: a plain PUT.
        await send(target, { method: 'PUT', body: bodyOf(firstPart), headers: { 'content-type': type } })
        return firstPart.byteLength
      }
      const created = await (await send(url(key, '?uploads'), { method: 'POST', headers: { 'content-type': type } })).text()
      const uploadId = /<UploadId>([^<]+)<\/UploadId>/.exec(created)?.[1]
      if (!uploadId) throw knitError('KNIT_E1804', `S3 did not start a multipart upload for ${key}: ${created}`)
      const id = encodeURIComponent(uploadId)
      const etags: string[] = []
      let size = 0
      try {
        const upload = async (body: Buffer): Promise<void> => {
          const number = etags.length + 1
          const res = await send(url(key, `?partNumber=${number}&uploadId=${id}`), { method: 'PUT', body: bodyOf(body) })
          etags.push(res.headers.get('etag') ?? '')
          size += body.byteLength
        }
        await upload(firstPart)
        let next: IteratorResult<Buffer> = second
        while (!next.done) {
          // An empty last part (the source ended on a part boundary) is not sent.
          if (next.value.byteLength) await upload(next.value)
          next = await iterator.next()
        }
        const body = `<CompleteMultipartUpload>${etags.map((etag, i) => `<Part><PartNumber>${i + 1}</PartNumber><ETag>${etag}</ETag></Part>`).join('')}</CompleteMultipartUpload>`
        const done = await send(url(key, `?uploadId=${id}`), { method: 'POST', body, headers: { 'content-type': 'application/xml' } })
        // S3 can answer 200 with an error document.
        const text = await done.text()
        if (/<Error>/.test(text)) throw knitError('KNIT_E1804', `S3 could not complete the upload of ${key}: ${text}`)
        return size
      }
      catch (error) {
        await iterator.return(undefined).catch(() => {})
        await send(url(key, `?uploadId=${id}`), { method: 'DELETE' }, [404]).catch(() => {})
        throw error
      }
    },
    async read(key, range) {
      const headers: Record<string, string> = range ? { range: `bytes=${range.start}-${range.end}` } : {}
      const res = await send(url(key), { method: 'GET', headers }, [404])
      if (res.status === 404) {
        await res.body?.cancel().catch(() => {})
        return null
      }
      return res.body ?? webStream(new Uint8Array())
    },
    async remove(key) {
      await send(url(key), { method: 'DELETE' }, [404])
    },
  }
}
