/**
 * Request body size limits, framework-agnostic: which limit applies to a request, what its
 * headers already tell, and a reader that stops a body (chunked ones included) past the limit.
 * Used by `server/middleware/01.body-limit.ts` and the upload endpoint.
 */
import type { Readable } from 'node:stream'

/** The upload endpoint, which has its own limit (`knit.storage.maxSize`). */
export const UPLOAD_PATH = '/api/_knit/files'

/** Room for multipart boundaries and part headers on top of the upload size. */
export const MULTIPART_OVERHEAD = 64 * 1024

/** Methods whose body h3 reads. */
const BODY_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

/** What the body limit needs from the settings. */
export interface BodyLimitSettings {
  /** Bytes; `0` means no limit. */
  maxBodySize: number
  /** Path prefixes the limit skips. */
  maxBodySizeExempt: readonly string[]
  /** `knit.storage.maxSize`: the upload endpoint's limit (plus multipart overhead). */
  uploadMaxSize: number
}

/** The limit for one request, in bytes, or `0` when none applies. */
export function bodyLimitFor(method: string, path: string, settings: BodyLimitSettings): number {
  if (!BODY_METHODS.has(method.toUpperCase())) return 0
  const pathname = path.split('?')[0] ?? path
  if (settings.maxBodySizeExempt.some(prefix => pathname.startsWith(prefix))) return 0
  if (pathname === UPLOAD_PATH || pathname === `${UPLOAD_PATH}/`) return settings.uploadMaxSize ? settings.uploadMaxSize + MULTIPART_OVERHEAD : 0
  return settings.maxBodySize
}

/**
 * What the request headers say about the body against `limit`:
 * `ok` (no body, or a declared length within the limit, which Node enforces),
 * `too-large` (declared length over the limit), or `stream` (chunked: count it while reading).
 */
export function checkDeclaredBody(headers: { contentLength?: string | undefined, transferEncoding?: string | undefined }, limit: number): 'ok' | 'too-large' | 'stream' {
  if (!limit) return 'ok'
  const declared = headers.contentLength?.trim()
  if (declared && /^\d+$/.test(declared)) return Number(declared) > limit ? 'too-large' : 'ok'
  if (headers.transferEncoding && /\bchunked\b/i.test(headers.transferEncoding)) return 'stream'
  return 'ok'
}

/** Thrown by `readBodyWithLimit` when the body grows past the limit. */
export class BodyTooLargeError extends Error {
  constructor(readonly limit: number) {
    super(`Request body exceeds ${limit} bytes`)
    this.name = 'BodyTooLargeError'
  }
}

/**
 * Reads `source` into one buffer, failing with `BodyTooLargeError` as soon as more than `limit`
 * bytes arrive (nothing past the limit is kept). The source is paused, not drained, on failure:
 * answer with `Connection: close` so the rest is never read.
 */
export function readBodyWithLimit(source: Readable, limit: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let size = 0
    const cleanup = (): void => {
      source.removeListener('data', onData)
      source.removeListener('end', onEnd)
      source.removeListener('error', onError)
    }
    function onData(chunk: Buffer | string): void {
      const buffer = typeof chunk === 'string' ? Buffer.from(chunk) : chunk
      size += buffer.byteLength
      if (limit && size > limit) {
        cleanup()
        source.pause()
        chunks.length = 0
        reject(new BodyTooLargeError(limit))
        return
      }
      chunks.push(buffer)
    }
    function onEnd(): void {
      cleanup()
      resolve(Buffer.concat(chunks))
    }
    function onError(error: Error): void {
      cleanup()
      reject(error)
    }
    source.on('data', onData)
    source.on('end', onEnd)
    source.on('error', onError)
  })
}

/**
 * The chunks of a Node stream, read with backpressure. Unlike the stream's own async iterator,
 * stopping early only pauses it, so the request can still be answered (with `Connection: close`).
 */
export async function* readableChunks(source: Readable): AsyncGenerator<Uint8Array> {
  while (true) {
    let chunk: Buffer | string | null
    while ((chunk = source.read() as Buffer | string | null) !== null) yield typeof chunk === 'string' ? Buffer.from(chunk) : chunk
    if (source.readableEnded) return
    // internal: the client went away; nobody reads the answer.
    if (source.destroyed) throw new Error('The request was aborted')
    await new Promise<void>((resolve, reject) => {
      const done = (): void => {
        cleanup()
        resolve()
      }
      const fail = (error: Error): void => {
        cleanup()
        reject(error)
      }
      const closed = (): void => {
        cleanup()
        if (source.readableEnded) resolve()
        else reject(new Error('The request was aborted')) // internal: the client went away
      }
      const cleanup = (): void => {
        source.removeListener('readable', done)
        source.removeListener('end', done)
        source.removeListener('error', fail)
        source.removeListener('close', closed)
      }
      source.once('readable', done)
      source.once('end', done)
      source.once('error', fail)
      source.once('close', closed)
    })
  }
}

/** Passes `source` through, failing with `BodyTooLargeError` once more than `limit` bytes went by (`0`: no limit). */
export async function* limitChunks(source: AsyncIterable<Uint8Array>, limit: number): AsyncGenerator<Uint8Array> {
  let size = 0
  for await (const chunk of source) {
    size += chunk.byteLength
    if (limit && size > limit) throw new BodyTooLargeError(limit)
    yield chunk
  }
}
