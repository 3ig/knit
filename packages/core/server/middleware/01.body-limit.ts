import { BodyTooLargeError, bodyLimitFor, checkDeclaredBody, readBodyWithLimit, UPLOAD_PATH } from '../lib/body-limit'
import { filesizeformat } from '../../shared/utils/humanize'

/**
 * Request body size limit (`NUXT_KNIT_SECURITY_MAX_BODY_SIZE`, default 1 MiB; uploads use
 * `NUXT_KNIT_STORAGE_MAX_SIZE`). A declared `Content-Length` over the limit gets 413 before
 * anything is read. A chunked body is read here up to the limit and handed to h3, so later
 * `readBody()` calls (and BetterAuth) see the buffered copy; the upload endpoint reads its own
 * after checking the session.
 */
export default defineEventHandler(async (event) => {
  // In-process requests made during SSR carry their body already.
  if ('__unenv__' in event.node.req) return
  const security = useKnitConfig().knit.security
  const uploadMaxSize = useStorageSettings().maxSize
  const limit = bodyLimitFor(event.method, event.path, {
    maxBodySize: security.maxBodySize,
    maxBodySizeExempt: security.maxBodySizeExempt,
    uploadMaxSize,
  })
  if (!limit) return
  const verdict = checkDeclaredBody({
    contentLength: getRequestHeader(event, 'content-length'),
    transferEncoding: getRequestHeader(event, 'transfer-encoding'),
  }, limit)
  if (verdict === 'ok') return
  const upload = event.path.split('?')[0]?.replace(/\/$/, '') === UPLOAD_PATH
  if (verdict === 'stream') {
    // Not on platforms that hand over a web Request (their own limits apply), and not twice.
    if (upload || event.web?.request || event._requestBody) return
    try {
      event._requestBody = new Uint8Array(await readBodyWithLimit(event.node.req, limit))
      return
    }
    catch (error) {
      if (!(error instanceof BodyTooLargeError)) throw error
    }
  }
  // Don't read the rest of an oversized body: close the connection after answering.
  setResponseHeader(event, 'connection', 'close')
  throw createError({ statusCode: 413, statusMessage: upload ? `Upload exceeds ${filesizeformat(uploadMaxSize)}` : `Request body exceeds ${filesizeformat(limit)}` })
})
