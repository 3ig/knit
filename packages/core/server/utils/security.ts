import type { H3Event } from 'h3'
import { checkCsrf, generateNonce, toOrigin, type SecuritySettings } from '../lib/security'

/** `runtimeConfig.knit.security`, validated once at startup (shared/config-schema.ts). */
export function useSecuritySettings(): SecuritySettings {
  return useKnitConfig().knit.security
}

/** The request URL as the client sees it (honours X-Forwarded-* only with `trustProxy`). */
export function getPublicRequestURL(event: H3Event): URL {
  const trust = useSecuritySettings().trustProxy
  return getRequestURL(event, { xForwardedHost: trust, xForwardedProto: trust })
}

/** True if the request reached the site over HTTPS (honouring `X-Forwarded-Proto` when `trustProxy` is on). */
export function isHttpsRequest(event: H3Event): boolean {
  return getPublicRequestURL(event).protocol === 'https:'
}

/** Origins allowed to make state-changing requests: this host, NUXT_BETTER_AUTH_URL and trusted origins. */
export function trustedRequestOrigins(): string[] {
  const settings = useSecuritySettings()
  const authOrigin = toOrigin(useKnitConfig().betterAuth.url)
  return [...(authOrigin ? [authOrigin] : []), ...settings.trustedOrigins.map(o => toOrigin(o) ?? o)]
}

/**
 * Knit's origin-based CSRF check for one request: throws 403 for a cross-site, cookie-authenticated
 * POST, PUT, PATCH or DELETE. The security middleware runs it for `/api/**`, and `defineEndpoint()`
 * routes run it wherever they are mounted (`endpoint: true`). Does nothing when
 * `NUXT_KNIT_SECURITY_CSRF` is off; `NUXT_KNIT_SECURITY_CSRF_EXEMPT` prefixes are skipped.
 * @param event The request.
 * @param options `endpoint: true` checks the request whatever its path.
 * @example
 * // server/routes/hooks/rebuild.post.ts: a plain handler outside /api/ that changes state
 * export default defineEventHandler((event) => {
 *   assertCsrf(event, { endpoint: true })
 *   // …
 * })
 */
export function assertCsrf(event: H3Event, options: { endpoint?: boolean } = {}): void {
  const settings = useSecuritySettings()
  if (!settings.csrf) return
  const verdict = checkCsrf(
    {
      method: event.method,
      path: event.path,
      header: name => getRequestHeader(event, name),
      requestOrigin: getPublicRequestURL(event).origin,
      ...(options.endpoint ? { endpoint: true } : {}),
    },
    { trustedOrigins: trustedRequestOrigins(), exempt: settings.csrfExempt, apiTokens: useKnitConfig().knit.auth.apiTokens.enabled },
  )
  if (!verdict.ok) {
    throw createError({ statusCode: 403, statusMessage: 'CSRF check failed', message: verdict.reason })
  }
}

/** Per-request CSP nonce (created on first use). Use it for any inline `<script>` you render yourself. */
export function useCspNonce(event: H3Event): string {
  event.context.knitCspNonce ||= generateNonce()
  return event.context.knitCspNonce
}

declare module 'h3' {
  interface H3EventContext {
    knitCspNonce?: string
  }
}
