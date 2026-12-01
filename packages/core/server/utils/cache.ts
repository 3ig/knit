import { createCache, createCacheDriver, parseCacheDriver, type CacheSetOptions, type KnitCache } from '../lib/cache'

let mounted: Promise<void> | undefined

/**
 * Mounts the configured driver (`runtimeConfig.knit.cache`: memory | fs | redis) at Nitro's
 * `cache` storage, which Nitro's own `cachedFunction`/`defineCachedEventHandler` also use.
 */
export function mountKnitCache(): Promise<void> {
  mounted ??= (async () => {
    const settings = useRuntimeConfig().knit.cache
    const driver = await createCacheDriver({ driver: parseCacheDriver(settings.driver), base: resolveAppPath(settings.base), url: settings.url })
    const root = useStorage()
    await root.unmount('cache')
    root.mount('cache', driver)
  })().catch((error: unknown) => {
    mounted = undefined
    throw error
  })
  return mounted
}

let _cache: KnitCache | undefined

/** The project's cache: `get`, `set(key, value, { ttl })`, `has`, `delete`, `clear`, `getOrSet`. */
export function useCache(): KnitCache {
  if (_cache) return _cache
  const inner = (): KnitCache => createCache(useStorage('cache'), Number(useRuntimeConfig().knit.cache.ttl) || 0)
  let cache: KnitCache | undefined
  const ready = async (): Promise<KnitCache> => {
    await mountKnitCache()
    cache ??= inner()
    return cache
  }
  _cache = {
    get: async key => (await ready()).get(key),
    set: async (key, value, options) => (await ready()).set(key, value, options),
    has: async key => (await ready()).has(key),
    delete: async key => (await ready()).delete(key),
    clear: async () => (await ready()).clear(),
    getOrSet: async (key, compute, options) => (await ready()).getOrSet(key, compute, options),
  }
  return _cache
}

/**
 * Memoises `fn` under `key` for `ttl` seconds (default `knit.cache.ttl`):
 * `const stats = await cached('blog:stats', () => computeStats(), { ttl: 60 })`.
 */
export function cached<T>(key: string, fn: () => T | Promise<T>, options?: CacheSetOptions): Promise<T> {
  return useCache().getOrSet(key, fn, options)
}
