/**
 * Database lifecycle: run startup work eagerly (so migrations are applied before the first
 * request) and close PGlite cleanly on shutdown. An unclean exit forces WAL recovery on the
 * next start, which e.g. advances serial sequences by 32.
 */
export default defineNitroPlugin((nitroApp) => {
  useFrameworkReady().catch((error: unknown) => {
    useLogger('db').withError(error).error('Database startup failed')
  })
  nitroApp.hooks.hook('close', async () => {
    await closeDB()
  })
})
