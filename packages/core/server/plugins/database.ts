import { setModelDatabase } from '../lib/models'

/**
 * Database lifecycle: run startup work eagerly (so migrations are applied before the first
 * request) and close PGlite cleanly on shutdown. An unclean exit forces WAL recovery on the
 * next start, which e.g. advances serial sequences by 32.
 *
 * Also makes `useDB()` the default database of model services created outside a request's own
 * code (Knit's library code, such as realtime delivery checking a row-level scope).
 */
export default defineNitroPlugin((nitroApp) => {
  setModelDatabase(() => useDB())
  useKnitReady().catch((error: unknown) => {
    useLogger('db').withError(error).error('Database startup failed')
  })
  nitroApp.hooks.hook('close', async () => {
    await closeDB()
  })
})
