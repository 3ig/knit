import type { UploadLimits } from '../../../../shared/files'

/**
 * The upload limits (`knit.storage.maxSize`, `knit.storage.allowedTypes`), public, so a file input
 * can refuse a file that is too large or of the wrong type before sending it.
 */
export default defineEventHandler((event): UploadLimits => {
  const { maxSize, allowedTypes } = useStorageSettings()
  setResponseHeader(event, 'Cache-Control', 'no-cache')
  return { maxSize, allowedTypes }
})
