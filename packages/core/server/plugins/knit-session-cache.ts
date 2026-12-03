import { sessionCacheExpiry } from '../../shared/auth'

/**
 * With the session cookie cache on (`knit.auth.sessionCache`), a write drops the cache cookie of
 * the user who made it: their next read asks the database, so a changed profile, active
 * organization or anything else on the session shows at once. (BetterAuth renews the cookie on
 * some of its routes and not on others, sometimes with the session as it was before the write.)
 * Other users' cached reads catch up within the cache time.
 */
export default defineNitroPlugin((nitroApp) => {
  nitroApp.hooks.hook('beforeResponse', (event, response) => {
    if (event.method === 'GET' || event.method === 'HEAD' || event.method === 'OPTIONS') return
    if (event.node.res.headersSent) return
    const body = response?.body
    // A web `Response` (the auth routes) carries its own cookies, sent after the event's: the
    // expiry must follow them to win.
    const own = body instanceof Response ? body.headers : undefined
    const set = [...[getResponseHeader(event, 'set-cookie') ?? []].flat().map(String), ...(own?.getSetCookie() ?? [])]
    for (const cookie of sessionCacheExpiry(event.headers.get('cookie'), set)) {
      if (own) own.append('set-cookie', cookie)
      else appendResponseHeader(event, 'set-cookie', cookie)
    }
  })
})
