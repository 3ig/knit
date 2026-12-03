import { configureHistory, setModelDatabase, setModelRequestContext, type ModelActor } from '../lib/models'

/**
 * Database lifecycle: run startup work eagerly (so migrations are applied before the first
 * request) and close PGlite cleanly on shutdown. An unclean exit forces WAL recovery on the
 * next start, which e.g. advances serial sequences by 32.
 *
 * Also makes `useDB()` the default database of model services created outside a request's own
 * code (Knit's library code, such as realtime delivery checking a row-level scope), and tells the
 * model layer about the current request: change history records the signed-in user (once the
 * request has resolved its session; the real admin while impersonating) and the request id of
 * plain `useModel()` writes.
 */
export default defineNitroPlugin((nitroApp) => {
  setModelDatabase(() => useDB())
  configureHistory({ keepDays: useKnitConfig().knit.history.keepDays })
  setModelRequestContext(() => {
    const event = useEvent()
    const session = event.context.authSession
    return {
      actor: session && !session.user.banned ? { user: session.user as ModelActor['user'], access: session.access, organization: event.context.authOrganization ?? null } : null,
      requestId: typeof event.context.requestId === 'string' ? event.context.requestId : null,
      // An impersonation session: history names the admin as the writer, not the user they act as.
      impersonatedBy: session?.session.impersonatedBy ?? null,
    }
  })
  useKnitReady().catch((error: unknown) => {
    useLogger('db').withError(error).error('Database startup failed')
  })
  nitroApp.hooks.hook('close', async () => {
    await closeDB()
  })
})
