import { CLIENT_IP_HEADER } from '../../lib/auth'
import { refusedAuthRoute, routeNamesProvider, signInOptionsFrom } from '../../lib/sign-in'

export default defineEventHandler(async (event) => {
  // Every BetterAuth plugin is always registered (so session types don't depend on settings);
  // the routes of a sign-in feature that is turned off answer 404 here.
  const route = event.path.replace(/^\/api\/auth/, '').split('?')[0] ?? ''
  const options = signInOptionsFrom(useKnitConfig())
  const provider = routeNamesProvider(route) && event.method === 'POST'
    ? ((await readBody<{ provider?: unknown } | null>(event).catch(() => null))?.provider)
    : undefined
  const refused = refusedAuthRoute(route, options, provider)
  if (refused) throw createError({ statusCode: 404, statusMessage: refused, data: { code: 'KNIT_E1909' } })

  // BetterAuth's rate limiter keys on a client-IP header. Set it from the socket (or, with
  // NUXT_BETTER_AUTH_TRUST_PROXY, from X-Forwarded-For), always replacing any client-sent value.
  const ip = getRequestIP(event, { xForwardedFor: useKnitConfig().betterAuth.trustProxy }) ?? ''
  event.node.req.headers[CLIENT_IP_HEADER] = ip
  event.headers.set(CLIENT_IP_HEADER, ip)
  return useServerAuth().handler(toWebRequest(event))
})
