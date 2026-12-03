import type { H3Event } from 'h3'
import { checkRateLimit, rateLimitHeaders, RateLimitError, resolveRateLimit, type RateLimitOption, type RateLimitResult } from '../lib/rate-limit'
import { clientIp } from '../lib/sign-in'

/**
 * Who a request is counted as: the API token, else the signed-in user, else the client address
 * (the proxy's entry in `X-Forwarded-For` with `NUXT_BETTER_AUTH_TRUST_PROXY`).
 * @internal
 */
export async function rateLimitCaller(event: H3Event): Promise<string> {
  const session = await getAuthSession(event)
  const token = event.context.authToken
  if (token) return `token:${token.id}`
  if (session) return `user:${session.user.id}`
  return `ip:${clientIp(getRequestHeader(event, 'x-forwarded-for'), getRequestIP(event), useKnitConfig().betterAuth.trustProxy)}`
}

/**
 * Counts this request against a limit and throws a 429 (`Retry-After`, `RateLimit-*` headers) when
 * the caller is over it. Resources, `defineEndpoint()` routes and uploads call it for you; call it
 * in a plain handler that needs a limit of its own.
 * @param event The request.
 * @param name What is limited; callers are counted per name.
 * @param rule At most `max` requests per `window` seconds (default 60) for one caller.
 * @experimental
 * @example
 * // server/api/export.post.ts
 * export default defineEventHandler(async (event) => {
 *   await assertRateLimit(event, 'export', { max: 5, window: 3600 })
 *   // …
 * })
 */
export async function assertRateLimit(event: H3Event, name: string, rule: { max: number, window?: number }): Promise<RateLimitResult | undefined> {
  return limitRequest(event, name, rule, 'writes')
}

/**
 * @internal
 * The limit for a resource, endpoint or upload request: the route's own `rateLimit` (counted per
 * route, under `name`), else the default for `kind` (counted across all routes).
 */
export async function limitRequest(event: H3Event, name: string, option: RateLimitOption | undefined, kind: 'writes' | 'uploads' | 'reads'): Promise<RateLimitResult | undefined> {
  const rule = resolveRateLimit(option, kind)
  if (!rule) return undefined
  const bucket = option ? name : kind
  const result = await checkRateLimit(`${bucket}|${await rateLimitCaller(event)}`, rule)
  setResponseHeaders(event, rateLimitHeaders(result))
  if (!result.allowed) throw new RateLimitError(result)
  return result
}
