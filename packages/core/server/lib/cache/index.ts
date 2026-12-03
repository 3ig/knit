/**
 * Cache framework over unstorage. Framework-agnostic: Nitro mounts the
 * driver at `useStorage('cache')`; `manage clearcache` opens the same driver directly.
 */
import { createStorage, type Driver, type Storage } from 'unstorage'
import fsDriver from 'unstorage/drivers/fs'
import { knitError } from '../../../shared/errors'
import { withSpan } from '../telemetry'

/** The cache drivers: `memory` (one process), `fs` or `redis` (shared). */
export type CacheDriverName = 'memory' | 'fs' | 'redis'

/** Cache settings (`NUXT_KNIT_CACHE_*`). */
export interface CacheSettings {
  /**
   * Where values are stored.
   * @default 'memory'
   */
  driver: CacheDriverName
  /** fs directory. */
  base: string
  /** redis URL. */
  url: string
  /**
   * Default TTL in seconds; `0` keeps values until they are deleted.
   * @default 300
   */
  ttl: number
  /**
   * Most entries the `memory` driver keeps before dropping the least recently used.
   * @default 10000
   */
  maxEntries: number
}

/** @internal Default for `maxEntries`. */
export const DEFAULT_CACHE_MAX_ENTRIES = 10_000
/** How often the memory driver drops expired entries (ms). */
const MEMORY_SWEEP_INTERVAL = 60_000
/** How often the fs driver deletes expired `useCache()` entries (ms). */
const FS_SWEEP_INTERVAL = 10 * 60_000

/**
 * Reads a driver name; anything unknown is `memory`.
 * @internal
 */
export function parseCacheDriver(value: unknown): CacheDriverName {
  return value === 'fs' || value === 'redis' ? value : 'memory'
}

/** @internal Options for `boundedMemoryDriver()`. */
export interface BoundedMemoryOptions {
  /** Most entries kept; past it, the least recently used one is dropped. Default 10 000. */
  maxEntries?: number
  /** How often expired entries are dropped, in ms (an unref'd timer); `0` turns the sweep off. Default 60 s. */
  sweepInterval?: number
  /** Clock, for tests. */
  now?: () => number
}

interface MemoryEntry {
  value: unknown
  /** Expiry (epoch ms) from the `ttl` write option, or null. */
  expires: number | null
}

/** Starts `fn` every `ms` milliseconds without keeping the process alive. */
function every(ms: number, fn: () => unknown): ReturnType<typeof setInterval> | undefined {
  if (!ms) return undefined
  const timer = setInterval(fn, ms)
  timer.unref?.()
  return timer
}

/**
 * @internal
 * An in-memory unstorage driver with a size bound and TTL: entries written with `{ ttl }`
 * (seconds) expire, expired entries are dropped on read and by a periodic sweep, and past
 * `maxEntries` the least recently used entry is evicted.
 * @example
 * const storage = createStorage({ driver: boundedMemoryDriver({ maxEntries: 1000 }) })
 */
export function boundedMemoryDriver(options: BoundedMemoryOptions = {}): Driver {
  const maxEntries = Math.max(1, options.maxEntries ?? DEFAULT_CACHE_MAX_ENTRIES)
  const now = options.now ?? Date.now
  // Map order is the LRU order: oldest first; a read moves the entry to the end.
  const data = new Map<string, MemoryEntry>()
  const live = (key: string): MemoryEntry | undefined => {
    const entry = data.get(key)
    if (!entry) return undefined
    if (entry.expires !== null && entry.expires <= now()) {
      data.delete(key)
      return undefined
    }
    return entry
  }
  const read = (key: string): unknown => {
    const entry = live(key)
    if (!entry) return null
    data.delete(key)
    data.set(key, entry)
    return entry.value
  }
  const write = (key: string, value: unknown, opts: { ttl?: number } | undefined): void => {
    const ttl = Number(opts?.ttl ?? 0)
    data.delete(key)
    data.set(key, { value, expires: ttl > 0 ? now() + ttl * 1000 : null })
    while (data.size > maxEntries) {
      const oldest = data.keys().next()
      if (oldest.done) break
      data.delete(oldest.value)
    }
  }
  const sweep = (): void => {
    const time = now()
    for (const [key, entry] of data) {
      if (entry.expires !== null && entry.expires <= time) data.delete(key)
    }
  }
  const timer = every(options.sweepInterval ?? MEMORY_SWEEP_INTERVAL, sweep)
  return {
    name: 'knit-memory',
    flags: { ttl: true },
    getInstance: () => ({ data, sweep }),
    hasItem: key => live(key) !== undefined,
    getItem: key => read(key) as string | null,
    getItemRaw: key => read(key),
    setItem: (key, value, opts) => write(key, value, opts),
    setItemRaw: (key, value, opts) => write(key, value, opts),
    removeItem: (key) => {
      data.delete(key)
    },
    getKeys: () => {
      sweep()
      return [...data.keys()]
    },
    clear: (base) => {
      if (!base) return data.clear()
      for (const key of data.keys()) if (key.startsWith(base)) data.delete(key)
    },
    dispose: () => {
      if (timer) clearInterval(timer)
      data.clear()
    },
  }
}

/**
 * @internal
 * Deletes the expired `useCache()` entries (key prefix `knit:`) a driver holds, reading the expiry
 * from each entry's envelope. Drivers without TTL support (fs) never expire unread keys on their own.
 * @returns How many entries were deleted.
 */
export async function sweepExpiredEntries(driver: Driver, now: number = Date.now()): Promise<number> {
  const keys = await driver.getKeys('', {})
  let removed = 0
  for (const key of keys) {
    if (!key.startsWith(`${CACHE_PREFIX}:`) && !key.startsWith(`${CACHE_PREFIX}/`)) continue
    try {
      const raw = await driver.getItem(key, {})
      const value: unknown = typeof raw === 'string' ? JSON.parse(raw) : raw
      if (isEnvelope(value) && value.e !== null && value.e <= now) {
        await driver.removeItem?.(key, {})
        removed++
      }
    }
    catch {
      // Unreadable or removed meanwhile: not ours to judge; the next sweep looks again.
    }
  }
  return removed
}

/** Wraps a driver with a periodic `sweepExpiredEntries()` (one at a time, unref'd timer). */
function withSweep(driver: Driver, interval: number): Driver {
  let running = false
  const timer = every(interval, async () => {
    if (running) return
    running = true
    try {
      await sweepExpiredEntries(driver)
    }
    catch {
      // The folder may be gone (clearcache); try again next time.
    }
    finally {
      running = false
    }
  })
  return {
    ...driver,
    async dispose() {
      if (timer) clearInterval(timer)
      await driver.dispose?.()
    },
  }
}

/** @internal Creates the unstorage driver for the configured backend. */
export async function createCacheDriver(settings: Pick<CacheSettings, 'driver' | 'base' | 'url'> & Partial<Pick<CacheSettings, 'maxEntries'>>): Promise<Driver> {
  switch (settings.driver) {
    case 'fs':
      if (!settings.base) throw knitError('KNIT_E1002', 'The fs cache driver needs a directory (NUXT_KNIT_CACHE_BASE).')
      return withSweep(fsDriver({ base: settings.base }), FS_SWEEP_INTERVAL)
    case 'redis': {
      if (!settings.url) throw knitError('KNIT_E1002', 'The redis cache driver needs NUXT_KNIT_CACHE_URL (e.g. redis://localhost:6379/0).')
      const { default: redisDriver } = await import('unstorage/drivers/redis')
      return redisDriver({ url: settings.url, base: 'knit' })
    }
    default:
      return boundedMemoryDriver({ maxEntries: settings.maxEntries ?? DEFAULT_CACHE_MAX_ENTRIES })
  }
}

/** @internal Key prefix for entries written by `useCache()` / `cached()`. */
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

/** Options for `set()`, `getOrSet()` and `cached()`. */
export interface CacheSetOptions {
  /** Seconds until the entry expires; `0` means never. Default: the configured TTL. */
  ttl?: number
}

/** The cache API `useCache()` returns. Values are stored as JSON. */
export interface KnitCache {
  /** The value under `key`, or `undefined` when missing or expired. */
  get: <T = unknown>(key: string) => Promise<T | undefined>
  /** Stores `value` under `key` for `options.ttl` seconds. */
  set: <T>(key: string, value: T, options?: CacheSetOptions) => Promise<void>
  /** True when `key` holds a value that has not expired. */
  has: (key: string) => Promise<boolean>
  /** Removes `key`. */
  delete: (key: string) => Promise<void>
  /** Removes every `useCache()` entry (Nitro's own cache entries are left alone). */
  clear: () => Promise<void>
  /** Returns the cached value, or computes, stores and returns it. */
  getOrSet: <T>(key: string, compute: () => T | Promise<T>, options?: CacheSetOptions) => Promise<T>
}

/**
 * A cache API over an unstorage instance. Concurrent misses for a key share one computation
 * within this process; with a shared driver (redis, fs) and N server processes, a cold key may
 * be computed up to N times.
 * Inside the server, use `useCache()` or `cached()`, which wrap the project's cache.
 * @param defaultTtl Seconds an entry lives when `set` gets no `ttl`; `0` means forever.
 * @example
 * import { createStorage } from 'unstorage'
 *
 * const cache = createCache(createStorage(), 60)
 * const stats = await cache.getOrSet('blog:stats', () => computeStats(), { ttl: 300 })
 * await cache.delete('blog:stats')
 */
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

  const getOrSet = async <T>(key: string, compute: () => T | Promise<T>, options: CacheSetOptions | undefined, span: { setAttribute: (key: string, value: boolean) => unknown } | undefined): Promise<T> => {
    const hit = await get<T>(key)
    span?.setAttribute('knit.cache.hit', hit !== undefined)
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
    getOrSet<T>(key: string, compute: () => T | Promise<T>, options?: CacheSetOptions): Promise<T> {
      return withSpan('cache.get_or_set', { 'knit.cache.key': key }, span => getOrSet(key, compute, options, span))
    },
  }
}

/** @internal Opens a standalone storage for the configured cache (used by `manage clearcache`). */
export async function openCacheStorage(settings: Pick<CacheSettings, 'driver' | 'base' | 'url'>): Promise<Storage> {
  return createStorage({ driver: await createCacheDriver(settings) })
}
