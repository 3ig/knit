/** Mounts the configured cache driver at startup (memory | fs | redis, `runtimeConfig.knit.cache`). */
export default defineNitroPlugin(() => {
  mountKnitCache().catch((error: unknown) => {
    console.error('[knit:cache] Could not mount the cache driver:', error instanceof Error ? error.message : error)
  })
})
