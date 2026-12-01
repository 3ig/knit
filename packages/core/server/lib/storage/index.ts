/**
 * File storage over unstorage: local filesystem by
 * default, any S3-compatible bucket via env. Framework-agnostic.
 */
import { createStorage, type Storage } from 'unstorage'
import fsDriver from 'unstorage/drivers/fs'
import s3Driver from 'unstorage/drivers/s3'
import type { StoredFile } from '../../../shared/files'
import { knitError } from '../../../shared/errors'

export type { StoredFile }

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
    return createStorage({ driver: s3Driver({ endpoint, region, bucket, accessKeyId, secretAccessKey }) })
  }
  if (!settings.dir) throw knitError('KNIT_E1002', 'The fs storage driver needs a directory (NUXT_KNIT_STORAGE_DIR).')
  return createStorage({ driver: fsDriver({ base: settings.dir }) })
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

/** `type/*` wildcards are supported; an empty list allows everything. */
export function isAllowedType(type: string, allowed: readonly string[]): boolean {
  if (!allowed.length) return true
  const t = type.toLowerCase()
  return allowed.some((a) => {
    const rule = a.toLowerCase()
    return rule.endsWith('/*') ? t.startsWith(rule.slice(0, -1)) : t === rule
  })
}

interface FileMeta extends StoredFile {
  uploadedAt: string
  uploadedBy: string | null
}

/**
 * Stores the bytes plus a metadata sidecar; returns what a `fileColumn` should hold. The key is
 * `<year>/<month>/<uuid>/<safe name>`, so names never collide.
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
  const key = [
    String(now.getUTCFullYear()),
    String(now.getUTCMonth() + 1).padStart(2, '0'),
    crypto.randomUUID(),
    safeFileName(input.name),
  ].join('/')
  const file: StoredFile = { key, name: input.name.slice(0, 255), size: input.data.byteLength, type: input.type || 'application/octet-stream' }
  await storage.setItemRaw(key, input.data)
  const meta: FileMeta = { ...file, uploadedAt: now.toISOString(), uploadedBy: input.uploadedBy ?? null }
  await storage.setItem(`${META_PREFIX}/${key}.json`, JSON.stringify(meta))
  return file
}

/** Reads a stored file's metadata (no bytes), or `null` if it doesn't exist. */
export async function readFileMeta(storage: Storage, key: string): Promise<StoredFile | null> {
  const raw = await storage.getItem(`${META_PREFIX}/${key}.json`)
  if (!raw) return null
  const meta = (typeof raw === 'string' ? JSON.parse(raw) : raw) as FileMeta
  return { key: meta.key, name: meta.name, size: meta.size, type: meta.type }
}

/** Reads a stored file (bytes + metadata), or null if it doesn't exist. */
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
