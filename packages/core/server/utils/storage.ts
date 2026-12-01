import type { Storage } from 'unstorage'
import { createFileStorage, type StorageSettings } from '../lib/storage'

let _storage: Storage | undefined

/** `runtimeConfig.knit.storage`, validated (shared/config-schema.ts), with the folder resolved. */
export function useStorageSettings(): StorageSettings & { maxSize: number, allowedTypes: string[] } {
  const s = useKnitConfig().knit.storage
  return {
    driver: s.driver,
    dir: resolveAppPath(s.dir),
    s3: {
      endpoint: s.s3.endpoint,
      region: s.s3.region,
      bucket: s.s3.bucket,
      accessKeyId: s.s3.accessKeyId,
      secretAccessKey: s.s3.secretAccessKey,
    },
    maxSize: s.maxSize,
    allowedTypes: s.allowedTypes,
  }
}

/**
 * The project's file storage: fs at `.data/uploads` by default,
 * S3-compatible with NUXT_KNIT_STORAGE_DRIVER=s3. Use with `saveFile` / `readFile` / `deleteFile`
 * from `@knit-framework/core/storage`.
 */
export function useFileStorage(): Storage {
  _storage ??= createFileStorage(useStorageSettings())
  return _storage
}
