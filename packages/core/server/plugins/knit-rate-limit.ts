import { configureRateLimit, databaseRateLimitStore, memoryRateLimitStore } from '../lib/rate-limit'
import type { QueueDatabase } from '../lib/tasks'

/** Sets up rate limiting from the `knit.rateLimit.*` settings. */
export default defineNitroPlugin(() => {
  const config = useKnitConfig().knit.rateLimit
  configureRateLimit({
    enabled: config.enabled,
    store: config.store === 'memory' ? memoryRateLimitStore() : databaseRateLimitStore(() => useDB() as unknown as QueueDatabase),
    defaults: { writes: config.writes, uploads: config.uploads, reads: config.reads },
  })
})
