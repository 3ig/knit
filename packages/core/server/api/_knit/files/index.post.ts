import type { StoredFile, UploadResponse } from '../../../../shared/files'
import { isAllowedType, saveFile } from '../../../lib/storage'
import { filesizeformat } from '../../../../shared/utils/humanize'

/**
 * Upload one or more files (multipart field `file`). Requires a signed-in user.
 * Limits: `knit.storage.maxSize` bytes per request, MIME types in `knit.storage.allowedTypes`.
 * Returns `{ files: StoredFile[] }`, ready to store in a `fileColumn()`.
 */
export default defineEventHandler(async (event): Promise<UploadResponse> => {
  const session = await requireAuth(event)
  const { maxSize, allowedTypes } = useStorageSettings()

  const declared = Number(getRequestHeader(event, 'content-length') ?? 0)
  if (maxSize && declared > maxSize + 64 * 1024) {
    throw createError({ statusCode: 413, statusMessage: `Upload exceeds ${filesizeformat(maxSize)}` })
  }

  const parts = (await readMultipartFormData(event)) ?? []
  const uploads = parts.filter(p => p.name === 'file' && p.filename !== undefined)
  if (!uploads.length) throw createError({ statusCode: 400, statusMessage: 'No file in field "file"' })

  const total = uploads.reduce((sum, p) => sum + p.data.byteLength, 0)
  if (maxSize && total > maxSize) {
    throw createError({ statusCode: 413, statusMessage: `Upload exceeds ${filesizeformat(maxSize)}` })
  }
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
