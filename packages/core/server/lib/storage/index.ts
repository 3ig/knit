/**
 * File storage over unstorage: local filesystem by
 * default, any S3-compatible bucket via env. Framework-agnostic.
 */
import { createStorage, type Storage } from 'unstorage'
import fsDriver from 'unstorage/drivers/fs'
import s3Driver from 'unstorage/drivers/s3'
import { isAllowedType, type StoredFile } from '../../../shared/files'
import { knitError } from '../../../shared/errors'
import { byteStore, chunksOf, fsByteStore, registerByteStore, s3ByteStore, type ByteRange, type ByteSource } from './streams'

export type { StoredFile }
export type { ByteRange, ByteSource }

/** File storage settings (`NUXT_KNIT_STORAGE_*`), as `createFileStorage()` takes them. */
export interface StorageSettings {
  /**
   * `fs` (a local folder) or `s3` (any S3-compatible service).
   * @default 'fs'
   */
  driver: 'fs' | 's3'
  /** fs directory. */
  dir: string
  /** Connection details for the `s3` driver; all five are required with it. */
  s3: {
    endpoint: string
    region: string
    bucket: string
    accessKeyId: string
    secretAccessKey: string
  }
}

/**
 * Opens an unstorage instance for the given settings. Inside the server, use `useFileStorage()`,
 * which does this once with the project's settings.
 */
export function createFileStorage(settings: StorageSettings): Storage {
  if (settings.driver === 's3') {
    const { endpoint, region, bucket, accessKeyId, secretAccessKey } = settings.s3
    const missing = Object.entries({ endpoint, region, bucket, accessKeyId, secretAccessKey }).filter(([, v]) => !v).map(([k]) => k)
    if (missing.length) throw knitError('KNIT_E1002', `S3 storage is missing: ${missing.join(', ')} (NUXT_KNIT_STORAGE_S3_*).`)
    const storage = createStorage({ driver: s3Driver({ endpoint, region, bucket, accessKeyId, secretAccessKey }) })
    return registerByteStore(storage, s3ByteStore({ endpoint, region, bucket, accessKeyId, secretAccessKey }))
  }
  if (!settings.dir) throw knitError('KNIT_E1002', 'The fs storage driver needs a directory (NUXT_KNIT_STORAGE_DIR).')
  return registerByteStore(createStorage({ driver: fsDriver({ base: settings.dir }) }), fsByteStore(settings.dir))
}

const META_PREFIX = '_meta'
const KEY_RE = /^(?!_meta\/)[\w-]+(?:\/[\w][\w.-]*)*$/

/** Keeps letters, digits, `.`, `-` and `_`; never empty, never a dotfile. */
export function safeFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? ''
  const cleaned = base.normalize('NFKD').replace(/[^\w.-]+/g, '-').replace(/-+/g, '-').replace(/^[.-]+/, '').slice(-120)
  return cleaned || 'file'
}

/** Validates a key taken from a URL (no traversal, no metadata access). */
export function isValidFileKey(key: string): boolean {
  return KEY_RE.test(key) && !key.split('/').some(part => part === '..' || part === '.')
}

export { isAllowedType }

interface FileMeta extends StoredFile {
  uploadedAt: string
  uploadedBy: string | null
}

/** `<year>/<month>/<uuid>/<safe name>`, so names never collide. */
function newFileKey(name: string, now: Date): string {
  return [
    String(now.getUTCFullYear()),
    String(now.getUTCMonth() + 1).padStart(2, '0'),
    crypto.randomUUID(),
    safeFileName(name),
  ].join('/')
}

async function writeMeta(storage: Storage, file: StoredFile, now: Date, uploadedBy: string | null | undefined): Promise<void> {
  const meta: FileMeta = { ...file, uploadedAt: now.toISOString(), uploadedBy: uploadedBy ?? null }
  await storage.setItem(`${META_PREFIX}/${file.key}.json`, JSON.stringify(meta))
}

/**
 * Stores the bytes plus a metadata sidecar; returns what a `fileColumn` should hold. The key is
 * `<year>/<month>/<uuid>/<safe name>`, so names never collide. For large files, `saveFileStream()`
 * writes without holding the file in memory.
 * @example
 * const file = await saveFile(useFileStorage(), {
 *   data: new Uint8Array(await blob.arrayBuffer()),
 *   name: 'report.pdf',
 *   type: 'application/pdf',
 *   uploadedBy: session.user.id,
 * })
 * await useModel(doc).update(id, { attachment: file })
 */
export async function saveFile(
  storage: Storage,
  input: { data: Uint8Array, name: string, type: string, uploadedBy?: string | null },
): Promise<StoredFile> {
  const now = new Date()
  const key = newFileKey(input.name, now)
  const file: StoredFile = { key, name: input.name.slice(0, 255), size: input.data.byteLength, type: input.type || 'application/octet-stream' }
  await storage.setItemRaw(key, input.data)
  await writeMeta(storage, file, now, input.uploadedBy)
  return file
}

/**
 * Stores a file from a stream, without holding it in memory: like `saveFile()`, with the size
 * counted while writing. With the `fs` driver the bytes go to a temporary file that is renamed
 * into place; with `s3`, larger files use a multipart upload. If the stream fails (or a caller's
 * limit throws from it), nothing is left in storage: no partial file and no metadata.
 * @experimental
 * @example
 * const file = await saveFileStream(useFileStorage(), {
 *   stream: response.body!,
 *   name: 'export.csv',
 *   type: 'text/csv',
 * })
 */
export async function saveFileStream(
  storage: Storage,
  input: { stream: ByteSource, name: string, type: string, uploadedBy?: string | null },
): Promise<StoredFile> {
  const now = new Date()
  const key = newFileKey(input.name, now)
  const type = input.type || 'application/octet-stream'
  const store = byteStore(storage)
  const size = await store.write(key, chunksOf(input.stream), type)
  const file: StoredFile = { key, name: input.name.slice(0, 255), size, type }
  try {
    await writeMeta(storage, file, now, input.uploadedBy)
  }
  catch (error) {
    await store.remove(key).catch(() => {})
    throw error
  }
  return file
}

/** Reads a stored file's metadata (no bytes), or `null` if it doesn't exist. */
export async function readFileMeta(storage: Storage, key: string): Promise<StoredFile | null> {
  const raw = await storage.getItem(`${META_PREFIX}/${key}.json`)
  if (!raw) return null
  const meta = (typeof raw === 'string' ? JSON.parse(raw) : raw) as FileMeta
  return { key: meta.key, name: meta.name, size: meta.size, type: meta.type }
}

/**
 * Opens a stored file for reading as a stream, all of it or only `range` (inclusive byte offsets,
 * as HTTP counts them; `end` is clamped to the file). Returns `null` if the file doesn't exist.
 * The size is in `file.size`; `readFileMeta()` gives it without opening the bytes.
 * @experimental
 * @example
 * const opened = await openFile(useFileStorage(), key, { start: 0, end: 1023 })
 * if (opened) return sendStream(event, opened.stream)
 */
export async function openFile(
  storage: Storage,
  key: string,
  range?: ByteRange,
): Promise<{ file: StoredFile, stream: ReadableStream<Uint8Array> } | null> {
  const file = await readFileMeta(storage, key)
  if (!file) return null
  if (range && (range.start < 0 || range.end < range.start || range.start >= file.size)) {
    throw knitError('KNIT_E1805', `Byte range ${range.start}-${range.end} is outside ${key} (${file.size} bytes)`)
  }
  const clamped = range ? { start: range.start, end: Math.min(range.end, file.size - 1) } : undefined
  const stream = await byteStore(storage).read(key, clamped)
  return stream ? { file, stream } : null
}

/** Reads a stored file (bytes + metadata), or null if it doesn't exist. For large files, use `openFile()`. */
export async function readFile(storage: Storage, key: string): Promise<{ file: StoredFile, data: Uint8Array } | null> {
  const file = await readFileMeta(storage, key)
  if (!file) return null
  const raw: unknown = await storage.getItemRaw(key)
  if (raw === null || raw === undefined) return null
  const data = raw instanceof Uint8Array ? raw : typeof raw === 'string' ? new TextEncoder().encode(raw) : new Uint8Array(raw as ArrayBuffer)
  return { file, data }
}

/** Deletes a stored file and its metadata. Missing files are ignored. */
export async function deleteFile(storage: Storage, key: string): Promise<void> {
  await storage.removeItem(key)
  await storage.removeItem(`${META_PREFIX}/${key}.json`)
}

export { fileColumn } from './column'
