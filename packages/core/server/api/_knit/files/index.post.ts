import type { H3Event } from 'h3'
import type { StoredFile, UploadResponse } from '../../../../shared/files'
import { deleteFile, isAllowedType, saveFileStream } from '../../../lib/storage'
import { chunksOf } from '../../../lib/storage/streams'
import { filesizeformat } from '../../../../shared/utils/humanize'
import { BodyTooLargeError, checkDeclaredBody, limitChunks, MULTIPART_OVERHEAD, readableChunks } from '../../../lib/body-limit'
import { MultipartError, multipartBoundary, parseMultipart } from '../../../lib/multipart'

/** The request body as chunks: streamed from the socket, or what a platform or test already holds. */
async function* requestChunks(event: H3Event): AsyncGenerator<Uint8Array> {
  const held = event.web?.request?.body ?? event._requestBody
  if (held instanceof ReadableStream) {
    yield* chunksOf(held as ReadableStream<Uint8Array>)
    return
  }
  if (held !== undefined && held !== null) {
    if (typeof held === 'string') yield Buffer.from(held)
    else if (held instanceof Uint8Array) yield held
    else if (held instanceof ArrayBuffer) yield new Uint8Array(held)
    return
  }
  const req = event.node.req
  if ('__unenv__' in req || 'body' in req || 'rawBody' in req) {
    // An in-process request (SSR, tests) carries its body already.
    const raw = await readRawBody(event, false)
    if (raw) yield raw
    return
  }
  yield* readableChunks(req)
}

/** Counts the bytes of every file in the request against `max`. */
function fileBytes(max: number): (source: AsyncIterable<Uint8Array>) => AsyncGenerator<Uint8Array> {
  let total = 0
  return async function* count(source) {
    for await (const chunk of source) {
      total += chunk.byteLength
      if (total > max) throw new BodyTooLargeError(max)
      yield chunk
    }
  }
}

/**
 * Upload one or more files (multipart field `file`). Requires a signed-in user.
 * Limits: `knit.storage.maxSize` bytes per request, MIME types in `knit.storage.allowedTypes`,
 * `knit.rateLimit.uploads` requests per minute for one user.
 * The body is parsed as it arrives and each file is streamed to storage, so memory use does not
 * grow with the file. A request refused part-way leaves nothing in storage.
 * Returns `{ files: StoredFile[] }`, ready to store in a `fileColumn()`.
 */
export default defineEventHandler(async (event): Promise<UploadResponse> => {
  const session = await requireAuth(event)
  await limitRequest(event, 'uploads', undefined, 'uploads')
  const { maxSize, allowedTypes } = useStorageSettings()

  // A refusal leaves the rest of the body unread: close the connection after answering.
  const refuse = (statusCode: number, statusMessage: string): Error => {
    setResponseHeader(event, 'connection', 'close')
    return createError({ statusCode, statusMessage })
  }
  const tooLarge = (): Error => refuse(413, `Upload exceeds ${filesizeformat(maxSize)}`)
  const noFile = (): Error => createError({ statusCode: 400, statusMessage: 'No file in field "file"' })

  // The body is counted while it is read (chunked uploads have no length to check up front)
  // and refused as soon as it passes the limit; 01.body-limit.ts already refused a declared
  // Content-Length over it.
  const limit = maxSize + MULTIPART_OVERHEAD
  if (checkDeclaredBody({ contentLength: getRequestHeader(event, 'content-length') }, limit) === 'too-large') throw tooLarge()
  const boundary = multipartBoundary(getRequestHeader(event, 'content-type'))
  if (!boundary) throw noFile()

  const storage = useFileStorage()
  const files: StoredFile[] = []
  const count = fileBytes(maxSize)
  try {
    for await (const part of parseMultipart(limitChunks(requestChunks(event), limit), boundary)) {
      if (part.name !== 'file' || part.filename === undefined) continue
      const type = part.type || 'application/octet-stream'
      if (!isAllowedType(type, allowedTypes)) throw refuse(415, `File type ${type} is not allowed`)
      files.push(await saveFileStream(storage, {
        stream: count(part.body),
        name: part.filename || 'file',
        type,
        uploadedBy: session.user.id,
      }))
    }
  }
  catch (error) {
    // Nothing of a refused request stays: remove the files of its earlier parts too.
    await Promise.all(files.map(file => deleteFile(storage, file.key).catch(() => {})))
    if (error instanceof BodyTooLargeError) throw tooLarge()
    if (error instanceof MultipartError) throw refuse(400, error.message)
    throw error
  }

  if (!files.length) throw noFile()
  setResponseStatus(event, 201)
  return { files }
})
