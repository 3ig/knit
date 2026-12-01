import type { Storage } from 'unstorage'
import { createFileStorage, type StorageSettings } from '../lib/storage'
import { parseList } from '../lib/security'

let _storage: Storage | undefined

/** `runtimeConfig.knit.storage`, normalised. */
export function useStorageSettings(): StorageSettings & { maxSize: number, allowedTypes: string[] } {
  const s = useRuntimeConfig().knit.storage
  return {
    driver: s.driver === 's3' ? 's3' : 'fs',
    dir: resolveAppPath(s.dir),
    s3: {
      endpoint: s.s3.endpoint,
      region: s.s3.region,
      bucket: s.s3.bucket,
      accessKeyId: s.s3.accessKeyId,
      secretAccessKey: s.s3.secretAccessKey,
    },
    maxSize: Number(s.maxSize) || 0,
    allowedTypes: parseList(s.allowedTypes),
  }
}

/**
 * The project's file storage (Django `default_storage`): fs at `.data/uploads` by default,
 * S3-compatible with NUXT_KNIT_STORAGE_DRIVER=s3. Use with `saveFile` / `readFile` / `deleteFile`
 * from `@knit-framework/core/storage`.
 */
export function useFileStorage(): Storage {
  _storage ??= createFileStorage(useStorageSettings())
  return _storage
}
