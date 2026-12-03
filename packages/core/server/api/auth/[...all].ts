import { CLIENT_IP_HEADER } from '../../lib/auth'
import { authRoutePath, clientIp, isRefusedAdminRoute, refusedAuthRoute, routeNamesProvider, signInOptionsFrom } from '../../lib/sign-in'

export default defineEventHandler(async (event) => {
  // Every BetterAuth plugin is always registered (so session types don't depend on settings);
  // the routes of a sign-in feature that is turned off answer 404 here.
  // Matched on the path BetterAuth will route. A path that parsing rewrites (`/api/auth/./admin/…`,
  // `%2e`, a doubled slash) is refused outright, so no spelling of a refused route gets past.
  const route = authRoutePath(event.node.req.originalUrl || event.node.req.url || event.path)
  if (route === null || route !== authRoutePath(event.path)) throw createError({ statusCode: 404, statusMessage: 'Not found' })
  const options = signInOptionsFrom(useKnitConfig())
  const provider = routeNamesProvider(route) && event.method === 'POST'
    ? ((await readBody<{ provider?: unknown } | null>(event).catch(() => null))?.provider)
    : undefined
  const refused = refusedAuthRoute(route, options, provider)
  if (refused) throw createError({ statusCode: 404, statusMessage: refused, data: { code: 'KNIT_E1909' } })
  if (isRefusedAdminRoute(route)) throw createError({ statusCode: 404, statusMessage: 'Not found' })

  // BetterAuth's rate limiter keys on a client-IP header. Set it from the socket (or, with
  // NUXT_BETTER_AUTH_TRUST_PROXY, from the proxy's entry in X-Forwarded-For), always replacing any
  // client-sent value.
  const ip = clientIp(getRequestHeader(event, 'x-forwarded-for'), getRequestIP(event), useKnitConfig().betterAuth.trustProxy)
  event.node.req.headers[CLIENT_IP_HEADER] = ip
  event.headers.set(CLIENT_IP_HEADER, ip)
  return useServerAuth().handler(toWebRequest(event))
})
