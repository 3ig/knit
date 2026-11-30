import { CLIENT_IP_HEADER } from '../../lib/auth'

export default defineEventHandler((event) => {
  // BetterAuth's rate limiter keys on a client-IP header. Set it from the socket (or, with
  // NUXT_BETTER_AUTH_TRUST_PROXY, from X-Forwarded-For), always replacing any client-sent value.
  const ip = getRequestIP(event, { xForwardedFor: Boolean(useRuntimeConfig().betterAuth.trustProxy) }) ?? ''
  event.node.req.headers[CLIENT_IP_HEADER] = ip
  event.headers.set(CLIENT_IP_HEADER, ip)
  return useServerAuth().handler(toWebRequest(event))
})
