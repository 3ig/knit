import { isValidFileKey, readFile } from '../../../lib/storage'

/** Inline-safe types; everything else is served as a download. */
const INLINE_TYPES = /^(?:image\/(?:png|jpeg|gif|webp|avif)|text\/plain|video\/|audio\/)/

/**
 * Serves an uploaded file (Django MEDIA_URL) with its stored content type. Public, like media
 * URLs; keys are unguessable UUID paths. Files are sandboxed so an upload can't run script on
 * this origin.
 */
export default defineEventHandler(async (event) => {
  const key = decodeURIComponent(getRouterParam(event, 'key') ?? '')
  if (!isValidFileKey(key)) throw createError({ statusCode: 404, statusMessage: 'File not found' })

  const stored = await readFile(useFileStorage(), key)
  if (!stored) throw createError({ statusCode: 404, statusMessage: 'File not found' })
  const { file, data } = stored

  const inline = INLINE_TYPES.test(file.type)
  const encodedName = encodeURIComponent(file.name)
  setResponseHeaders(event, {
    'Content-Type': file.type,
    'Content-Length': String(data.byteLength),
    'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodedName}`,
    'Content-Security-Policy': "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; sandbox",
    'Cache-Control': 'public, max-age=31536000, immutable',
    'Cross-Origin-Resource-Policy': 'same-origin',
  })
  return data
})
