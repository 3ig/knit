/**
 * A streaming `multipart/form-data` parser: parts arrive as they are read, and a part's body is a
 * stream of chunks, so a file is never held in memory whole. Framework-agnostic.
 * @internal
 */

/** One part of a multipart body. Read `body` before asking for the next part, or it is skipped. */
export interface MultipartPart {
  /** The form field name. */
  name: string
  /** The file name, for a file field (may be empty when no file was chosen). */
  filename?: string | undefined
  /** The part's `Content-Type`. */
  type?: string | undefined
  /** The part's bytes. */
  body: AsyncIterable<Uint8Array>
}

/** The body is not valid multipart (missing boundary, cut short, oversized part headers). */
export class MultipartError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'MultipartError'
  }
}

/** Part headers larger than this are refused. */
const MAX_HEADER_SIZE = 16 * 1024

/** The boundary of a `multipart/form-data` content type, or `null`. */
export function multipartBoundary(contentType: string | undefined): string | null {
  if (!contentType || !/^\s*multipart\/form-data\s*(?:;|$)/i.test(contentType)) return null
  const match = /;\s*boundary\s*=\s*(?:"([^"]+)"|([^\s;]+))/i.exec(contentType)
  const boundary = match?.[1] ?? match?.[2]
  return boundary && boundary.length <= 70 ? boundary : null
}

/** A header parameter (`name="file"`, `filename*=UTF-8''r%C3%A9sum%C3%A9.pdf`). */
function headerParam(value: string, name: string): string | undefined {
  const extended = new RegExp(`;\\s*${name}\\*\\s*=\\s*([^']*)'[^']*'([^;]*)`, 'i').exec(value)
  if (extended) {
    try {
      return decodeURIComponent(extended[2]!.trim())
    }
    catch {
      return extended[2]!.trim()
    }
  }
  const plain = new RegExp(`;\\s*${name}\\s*=\\s*(?:"((?:[^"\\\\]|\\\\.)*)"|([^;]*))`, 'i').exec(value)
  if (!plain) return undefined
  return plain[1] !== undefined ? plain[1].replace(/\\(.)/g, '$1') : plain[2]!.trim()
}

type Event
  = | { kind: 'headers', headers: Map<string, string> }
    | { kind: 'data', chunk: Uint8Array }
    | { kind: 'end' }

const CRLF = Buffer.from('\r\n')
const HEADER_END = Buffer.from('\r\n\r\n')

async function* scan(source: AsyncIterable<Uint8Array>, boundary: string): AsyncGenerator<Event> {
  const delimiter = Buffer.from(`\r\n--${boundary}`)
  // The first boundary has no CRLF in front of it: add one so every boundary looks the same.
  let buf: Buffer = Buffer.from(CRLF)
  type State = 'preamble' | 'boundary' | 'headers' | 'body' | 'done'
  let state = 'preamble' as State

  function* step(): Generator<Event> {
    while (true) {
      if (state === 'preamble') {
        const at = buf.indexOf(delimiter)
        if (at < 0) {
          buf = buf.subarray(Math.max(0, buf.length - delimiter.length + 1))
          return
        }
        buf = buf.subarray(at + delimiter.length)
        state = 'boundary'
      }
      else if (state === 'boundary') {
        if (buf.length < 2) return
        if (buf[0] === 0x2D && buf[1] === 0x2D) {
          state = 'done'
          return
        }
        const at = buf.indexOf(CRLF)
        if (at < 0) {
          if (buf.length > 1024) throw new MultipartError('Malformed multipart boundary line')
          return
        }
        if (!/^[ \t]*$/.test(buf.subarray(0, at).toString('latin1'))) throw new MultipartError('Malformed multipart boundary line')
        buf = buf.subarray(at + 2)
        state = 'headers'
      }
      else if (state === 'headers') {
        if (buf.length < 2) return
        // A part with no headers at all starts with the blank line right away.
        if (buf[0] === 0x0D && buf[1] === 0x0A) {
          buf = buf.subarray(2)
          state = 'body'
          yield { kind: 'headers', headers: new Map() }
          continue
        }
        const at = buf.indexOf(HEADER_END)
        if (at < 0) {
          if (buf.length > MAX_HEADER_SIZE) throw new MultipartError('Multipart part headers are too large')
          return
        }
        const headers = new Map<string, string>()
        for (const line of buf.subarray(0, at).toString('utf8').split('\r\n')) {
          const colon = line.indexOf(':')
          if (colon > 0) headers.set(line.slice(0, colon).trim().toLowerCase(), line.slice(colon + 1).trim())
        }
        buf = buf.subarray(at + HEADER_END.length)
        state = 'body'
        yield { kind: 'headers', headers }
      }
      else if (state === 'body') {
        const at = buf.indexOf(delimiter)
        if (at < 0) {
          // Keep what could be the start of the next delimiter; hand over the rest.
          const safe = buf.length - delimiter.length + 1
          if (safe > 0) {
            yield { kind: 'data', chunk: buf.subarray(0, safe) }
            buf = buf.subarray(safe)
          }
          return
        }
        if (at > 0) yield { kind: 'data', chunk: buf.subarray(0, at) }
        yield { kind: 'end' }
        buf = buf.subarray(at + delimiter.length)
        state = 'boundary'
      }
      else {
        return
      }
    }
  }

  for await (const chunk of source) {
    if (state === 'done') continue // the epilogue is ignored
    buf = buf.length ? Buffer.concat([buf, chunk]) : Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength)
    yield* step()
  }
  yield* step()
  if (state !== 'done') throw new MultipartError('The multipart body ended before its closing boundary')
}

/**
 * Parses a `multipart/form-data` body as it streams in. Each part's `body` must be read (or left
 * alone, which skips it) before the next part comes.
 * @example
 * for await (const part of parseMultipart(chunks, multipartBoundary(contentType)!)) {
 *   if (part.filename !== undefined) await saveFileStream(storage, { stream: part.body, name: part.filename, type: part.type ?? '' })
 * }
 */
export async function* parseMultipart(source: AsyncIterable<Uint8Array>, boundary: string): AsyncGenerator<MultipartPart> {
  const events = scan(source, boundary)
  while (true) {
    const next = await events.next()
    if (next.done) return
    if (next.value.kind !== 'headers') continue
    const headers = next.value.headers
    const disposition = headers.get('content-disposition') ?? ''
    let finished = false
    const body: AsyncIterable<Uint8Array> = {
      async* [Symbol.asyncIterator]() {
        while (!finished) {
          const event = await events.next()
          if (event.done) throw new MultipartError('The multipart body ended inside a part')
          if (event.value.kind === 'end') finished = true
          else if (event.value.kind === 'data') yield event.value.chunk
        }
      },
    }
    yield {
      name: headerParam(disposition, 'name') ?? '',
      filename: headerParam(disposition, 'filename'),
      type: headers.get('content-type') || undefined,
      body,
    }
    // Skip whatever of the body the caller did not read.
    while (!finished) {
      const event = await events.next()
      if (event.done) throw new MultipartError('The multipart body ended inside a part')
      if (event.value.kind === 'end') finished = true
    }
  }
}
