import { isValidFileKey, openFile, readFileMeta } from '../../../lib/storage'
import { parseRange } from '../../../lib/storage/range'

/** Inline-safe types; everything else is served as a download. */
const INLINE_TYPES = /^(?:image\/(?:png|jpeg|gif|webp|avif)|text\/plain|video\/|audio\/)/

/**
 * Serves an uploaded file with its stored content type. Public, like media
 * URLs; keys are unguessable UUID paths. Files are sandboxed so an upload can't run script on
 * this origin. The bytes are streamed from storage, and a `Range` request gets only its part
 * (206), so audio and video can seek.
 */
export default defineEventHandler(async (event) => {
  const key = decodeURIComponent(getRouterParam(event, 'key') ?? '')
  if (!isValidFileKey(key)) throw createError({ statusCode: 404, statusMessage: 'File not found' })

  const storage = useFileStorage()
  const file = await readFileMeta(storage, key)
  if (!file) throw createError({ statusCode: 404, statusMessage: 'File not found' })

  const inline = INLINE_TYPES.test(file.type)
  const encodedName = encodeURIComponent(file.name)
  setResponseHeaders(event, {
    'Content-Type': file.type,
    'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodedName}`,
    'Content-Security-Policy': 'default-src \'none\'; img-src \'self\'; media-src \'self\'; style-src \'unsafe-inline\'; sandbox',
    'Cache-Control': 'public, max-age=31536000, immutable',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Accept-Ranges': 'bytes',
  })

  const range = parseRange(getRequestHeader(event, 'range'), file.size)
  if (range === 'unsatisfiable') {
    setResponseStatus(event, 416)
    setResponseHeaders(event, { 'Content-Range': `bytes */${file.size}`, 'Content-Length': '0' })
    return ''
  }

  const opened = await openFile(storage, key, range ?? undefined)
  if (!opened) throw createError({ statusCode: 404, statusMessage: 'File not found' })
  if (range) {
    setResponseStatus(event, 206)
    setResponseHeaders(event, {
      'Content-Range': `bytes ${range.start}-${range.end}/${file.size}`,
      'Content-Length': String(range.end - range.start + 1),
    })
  }
  else {
    setResponseHeader(event, 'Content-Length', file.size)
  }
  return sendStream(event, opened.stream)
})
