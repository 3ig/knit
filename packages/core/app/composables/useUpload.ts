import { FILES_ENDPOINT, FILES_LIMITS_ENDPOINT, isAllowedType, type StoredFile, type UploadLimits, type UploadResponse } from '#knit/files-types'

/** How far an upload is, as `useUpload().progress` reports it. */
export interface UploadProgress {
  /** Bytes sent so far. */
  loaded: number
  /** Bytes to send (the request body, a little more than the files). */
  total: number
  /** 0–100. */
  percent: number
  /** Recent speed, in bytes per second (`0` until it can be measured). */
  bytesPerSecond: number
  /** Estimated seconds left, or `null` until it can be estimated. */
  secondsLeft: number | null
  /** `sending` while bytes go out; `processing` once they are all sent and the server is storing them. */
  phase: 'sending' | 'processing'
}

/** An upload that `cancel()` stopped. */
export class UploadCancelledError extends Error {
  constructor() {
    super('Upload cancelled')
    this.name = 'UploadCancelledError'
  }
}

/** The server refused the upload, or it could not be sent. `status` is `0` for a network error. */
export class UploadError extends Error {
  constructor(message: string, readonly status: number) {
    super(message)
    this.name = 'UploadError'
  }
}

function responseMessage(xhr: XMLHttpRequest): string | undefined {
  try {
    const body = JSON.parse(xhr.responseText) as { statusMessage?: string, message?: string }
    return body.statusMessage || body.message
  }
  catch {
    return xhr.statusText || undefined
  }
}

/**
 * Uploads files to `/api/_knit/files` with progress, speed, time left and cancel, for upload UIs
 * of your own (`<KnitFileInput>` uses it). The browser streams the file and the server stores it
 * as it arrives, so large files are fine up to `NUXT_KNIT_STORAGE_MAX_SIZE`.
 * `check(file)` tells you before sending whether the server would refuse a file.
 * @experimental
 * @example
 * ```ts
 * const { upload, cancel, progress, uploading } = useUpload()
 * const [file] = await upload(input.files![0]!)
 * // progress.value: { percent: 42, bytesPerSecond: 4_200_000, secondsLeft: 12, … }
 * ```
 */
export function useUpload() {
  const progress = ref<UploadProgress | null>(null)
  const uploading = ref(false)
  const error = ref<string | null>(null)
  const limits = useState<UploadLimits | null>('knit:upload-limits', () => null)
  let current: XMLHttpRequest | null = null

  /** The server's limits, fetched once per page load. */
  async function loadLimits(): Promise<UploadLimits | null> {
    if (limits.value) return limits.value
    try {
      limits.value = await $fetch<UploadLimits>(FILES_LIMITS_ENDPOINT)
    }
    catch {
      // Unknown limits only skip the early check; the server still enforces them.
    }
    return limits.value
  }

  /**
   * Why the server would refuse `file`: `{ reason: 'size', max }`, `{ reason: 'type', type }`, or
   * `null` when it is fine (or the limits are unknown).
   */
  async function check(file: File): Promise<{ reason: 'size', max: number } | { reason: 'type', type: string } | null> {
    const known = await loadLimits()
    if (!known) return null
    if (file.size > known.maxSize) return { reason: 'size', max: known.maxSize }
    const type = file.type || 'application/octet-stream'
    if (!isAllowedType(type, known.allowedTypes)) return { reason: 'type', type }
    return null
  }

  /** Uploads one or more files in one request; resolves with the stored files, in order. */
  function upload(files: File | File[]): Promise<StoredFile[]> {
    if (import.meta.server) return Promise.reject(new UploadError('Uploads run in the browser', 0))
    cancel()
    const list = Array.isArray(files) ? files : [files]
    const body = new FormData()
    for (const file of list) body.append('file', file)

    uploading.value = true
    error.value = null
    progress.value = { loaded: 0, total: list.reduce((n, f) => n + f.size, 0), percent: 0, bytesPerSecond: 0, secondsLeft: null, phase: 'sending' }

    return new Promise<StoredFile[]>((resolve, reject) => {
      const xhr = new XMLHttpRequest()
      current = xhr
      let lastTime = performance.now()
      let lastLoaded = 0
      let speed = 0
      const finish = (): void => {
        if (current === xhr) current = null
        uploading.value = false
      }

      xhr.upload.addEventListener('progress', (event) => {
        if (!event.lengthComputable) return
        const now = performance.now()
        const elapsed = (now - lastTime) / 1000
        if (elapsed >= 0.25) {
          const sample = (event.loaded - lastLoaded) / elapsed
          // Smoothed, so the estimate doesn't jump around.
          speed = speed ? speed * 0.7 + sample * 0.3 : sample
          lastTime = now
          lastLoaded = event.loaded
        }
        const done = event.loaded >= event.total
        progress.value = {
          loaded: event.loaded,
          total: event.total,
          percent: Math.min(100, Math.round((event.loaded / event.total) * 100)),
          bytesPerSecond: speed,
          secondsLeft: speed > 0 ? Math.max(0, (event.total - event.loaded) / speed) : null,
          phase: done ? 'processing' : 'sending',
        }
      })
      xhr.upload.addEventListener('load', () => {
        if (progress.value) progress.value = { ...progress.value, loaded: progress.value.total, percent: 100, secondsLeft: 0, phase: 'processing' }
      })
      xhr.addEventListener('load', () => {
        finish()
        if (xhr.status === 201 || xhr.status === 200) {
          try {
            resolve((JSON.parse(xhr.responseText) as UploadResponse).files)
            return
          }
          catch {
            // Not the JSON we expect: reported as a failure below.
          }
        }
        const message = responseMessage(xhr) ?? `Upload failed (${xhr.status})`
        error.value = message
        reject(new UploadError(message, xhr.status))
      })
      xhr.addEventListener('error', () => {
        finish()
        const message = 'The upload was interrupted. Check your connection and try again.'
        error.value = message
        reject(new UploadError(message, 0))
      })
      xhr.addEventListener('abort', () => {
        finish()
        progress.value = null
        reject(new UploadCancelledError())
      })

      xhr.open('POST', FILES_ENDPOINT)
      xhr.setRequestHeader('accept', 'application/json')
      xhr.send(body)
    })
  }

  /** Stops the upload in progress, if any (its promise rejects with `UploadCancelledError`). */
  function cancel(): void {
    current?.abort()
    current = null
  }

  // Leaving the page mid-upload loses it: ask first. And a component that goes away stops its upload.
  if (import.meta.client && getCurrentInstance()) {
    const warn = (event: BeforeUnloadEvent): void => {
      if (!uploading.value) return
      event.preventDefault()
      event.returnValue = ''
    }
    onMounted(() => window.addEventListener('beforeunload', warn))
    onBeforeUnmount(() => {
      window.removeEventListener('beforeunload', warn)
      cancel()
    })
  }

  return {
    /** Uploads files; resolves with the `StoredFile`s. */
    upload,
    /** Stops the upload in progress. */
    cancel,
    /** Whether the server would refuse a file, before sending it. */
    check,
    /** The server's upload limits (`null` until `check()` or `loadLimits()` ran). */
    limits: readonly(limits),
    loadLimits,
    /** Progress of the upload in progress, or `null`. */
    progress: readonly(progress),
    /** True while an upload is in progress. */
    uploading: readonly(uploading),
    /** The last error message, or `null`. */
    error: readonly(error),
  }
}
