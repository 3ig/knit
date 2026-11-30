/** Mounts the configured cache driver at startup (memory | fs | redis, `runtimeConfig.knit.cache`). */
export default defineNitroPlugin(() => {
  mountKnitCache().catch((error: unknown) => {
    useLogger('cache').withError(error).error('Could not mount the cache driver')
  })
})
