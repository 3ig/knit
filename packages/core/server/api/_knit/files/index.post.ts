import type { StoredFile, UploadResponse } from '../../../../shared/files'
import { isAllowedType, saveFile } from '../../../lib/storage'
import { filesizeformat } from '../../../../shared/utils/humanize'
import { BodyTooLargeError, checkDeclaredBody, MULTIPART_OVERHEAD, readBodyWithLimit } from '../../../lib/body-limit'

/**
 * Upload one or more files (multipart field `file`). Requires a signed-in user.
 * Limits: `knit.storage.maxSize` bytes per request, MIME types in `knit.storage.allowedTypes`,
 * `knit.rateLimit.uploads` requests per minute for one user.
 * Returns `{ files: StoredFile[] }`, ready to store in a `fileColumn()`.
 */
export default defineEventHandler(async (event): Promise<UploadResponse> => {
  const session = await requireAuth(event)
  await limitRequest(event, 'uploads', undefined, 'uploads')
  const { maxSize, allowedTypes } = useStorageSettings()

  // The body is counted while it is read (chunked uploads have no length to check up front)
  // and refused as soon as it passes the limit; 01.body-limit.ts already refused a declared
  // Content-Length over it.
  const tooLarge = (): Error => {
    setResponseHeader(event, 'connection', 'close')
    return createError({ statusCode: 413, statusMessage: `Upload exceeds ${filesizeformat(maxSize)}` })
  }
  const limit = maxSize + MULTIPART_OVERHEAD
  if (checkDeclaredBody({ contentLength: getRequestHeader(event, 'content-length') }, limit) === 'too-large') throw tooLarge()
  if (!event.web?.request && !event._requestBody && !('__unenv__' in event.node.req)) {
    try {
      event._requestBody = new Uint8Array(await readBodyWithLimit(event.node.req, limit))
    }
    catch (error) {
      if (error instanceof BodyTooLargeError) throw tooLarge()
      throw error
    }
  }

  const parts = (await readMultipartFormData(event)) ?? []
  const uploads = parts.filter(p => p.name === 'file' && p.filename !== undefined)
  if (!uploads.length) throw createError({ statusCode: 400, statusMessage: 'No file in field "file"' })

  const total = uploads.reduce((sum, p) => sum + p.data.byteLength, 0)
  if (total > maxSize) throw tooLarge()
  for (const part of uploads) {
    const type = part.type || 'application/octet-stream'
    if (!isAllowedType(type, allowedTypes)) {
      throw createError({ statusCode: 415, statusMessage: `File type ${type} is not allowed` })
    }
  }

  const storage = useFileStorage()
  const files: StoredFile[] = []
  for (const part of uploads) {
    files.push(await saveFile(storage, {
      data: new Uint8Array(part.data),
      name: part.filename || 'file',
      type: part.type || 'application/octet-stream',
      uploadedBy: session.user.id,
    }))
  }
  setResponseStatus(event, 201)
  return { files }
})
