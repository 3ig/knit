/**
 * Cache framework (Django `django.core.cache`) over unstorage. Framework-agnostic: Nitro mounts the
 * driver at `useStorage('cache')`; `manage clearcache` opens the same driver directly.
 */
import { createStorage, type Driver, type Storage } from 'unstorage'
import fsDriver from 'unstorage/drivers/fs'
import memoryDriver from 'unstorage/drivers/memory'

export type CacheDriverName = 'memory' | 'fs' | 'redis'

export interface CacheSettings {
  driver: CacheDriverName
  /** fs directory. */
  base: string
  /** redis URL. */
  url: string
  /** Default TTL in seconds. */
  ttl: number
}

export function parseCacheDriver(value: unknown): CacheDriverName {
  return value === 'fs' || value === 'redis' ? value : 'memory'
}

/** Creates the unstorage driver for the configured backend. */
export async function createCacheDriver(settings: Pick<CacheSettings, 'driver' | 'base' | 'url'>): Promise<Driver> {
  switch (settings.driver) {
    case 'fs':
      if (!settings.base) throw new Error('The fs cache driver needs a directory (NUXT_KNIT_CACHE_BASE).')
      return fsDriver({ base: settings.base })
    case 'redis': {
      if (!settings.url) throw new Error('The redis cache driver needs NUXT_KNIT_CACHE_URL (e.g. redis://localhost:6379/0).')
      const { default: redisDriver } = await import('unstorage/drivers/redis')
      return redisDriver({ url: settings.url, base: 'knit' })
    }
    default:
      return memoryDriver()
  }
}

/** Key prefix for entries written by `useCache()` / `cached()`. */
export const CACHE_PREFIX = 'knit'

interface Envelope<T> {
  /** Value. */
  v: T
  /** Expiry (epoch ms) or null for no expiry. */
  e: number | null
}

function isEnvelope(value: unknown): value is Envelope<unknown> {
  return !!value && typeof value === 'object' && 'v' in value && 'e' in value
}

export interface CacheSetOptions {
  /** Seconds until the entry expires; `0` means never. Default: the configured TTL. */
  ttl?: number
}

export interface KnitCache {
  get: <T = unknown>(key: string) => Promise<T | undefined>
  set: <T>(key: string, value: T, options?: CacheSetOptions) => Promise<void>
  has: (key: string) => Promise<boolean>
  delete: (key: string) => Promise<void>
  /** Removes every `useCache()` entry (Nitro's own cache entries are left alone). */
  clear: () => Promise<void>
  /** Returns the cached value, or computes, stores and returns it (Django `get_or_set`). */
  getOrSet: <T>(key: string, compute: () => T | Promise<T>, options?: CacheSetOptions) => Promise<T>
}

/** A Django-style cache API over an unstorage instance. Concurrent misses for a key share one computation. */
export function createCache(storage: Storage, defaultTtl: number): KnitCache {
  const inflight = new Map<string, Promise<unknown>>()
  const k = (key: string): string => `${CACHE_PREFIX}:${key}`

  const get = async <T>(key: string): Promise<T | undefined> => {
    const raw = await storage.getItem(k(key))
    if (!isEnvelope(raw)) return undefined
    if (raw.e !== null && raw.e <= Date.now()) {
      await storage.removeItem(k(key))
      return undefined
    }
    return raw.v as T
  }

  const set = async <T>(key: string, value: T, options?: CacheSetOptions): Promise<void> => {
    const ttl = options?.ttl ?? defaultTtl
    const envelope: Envelope<T> = { v: value, e: ttl > 0 ? Date.now() + ttl * 1000 : null }
    // Drivers that support TTL natively (redis) also expire the key themselves.
    await storage.setItem(k(key), envelope as unknown as string, ttl > 0 ? { ttl } : undefined)
  }

  return {
    get,
    set,
    async has(key) {
      return (await get(key)) !== undefined
    },
    async delete(key) {
      await storage.removeItem(k(key))
    },
    async clear() {
      const keys = await storage.getKeys(CACHE_PREFIX)
      await Promise.all(keys.map(key => storage.removeItem(key)))
    },
    async getOrSet<T>(key: string, compute: () => T | Promise<T>, options?: CacheSetOptions): Promise<T> {
      const hit = await get<T>(key)
      if (hit !== undefined) return hit
      const pending = inflight.get(key)
      if (pending) return pending as Promise<T>
      const run = (async () => {
        try {
          const value = await compute()
          await set(key, value, options)
          return value
        }
        finally {
          inflight.delete(key)
        }
      })()
      inflight.set(key, run)
      return run
    },
  }
}

/** Opens a standalone storage for the configured cache (used by `manage clearcache`). */
export async function openCacheStorage(settings: Pick<CacheSettings, 'driver' | 'base' | 'url'>): Promise<Storage> {
  return createStorage({ driver: await createCacheDriver(settings) })
}
