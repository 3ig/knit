import type { H3Event } from 'h3'
import { generateNonce, parseList, toBool, toOrigin, type SecuritySettings } from '../lib/security'

/** `runtimeConfig.knit.security`, normalised (env overrides arrive as strings). */
export function useSecuritySettings(): SecuritySettings {
  const s = useRuntimeConfig().knit.security
  return {
    csrf: toBool(s.csrf, true),
    trustedOrigins: parseList(s.trustedOrigins),
    csrfExempt: parseList(s.csrfExempt),
    csp: toBool(s.csp, true),
    cspReportOnly: toBool(s.cspReportOnly, false),
    cspExtra: String(s.cspExtra ?? ''),
    frameOptions: String(s.frameOptions ?? ''),
    referrerPolicy: String(s.referrerPolicy ?? ''),
    crossOriginOpenerPolicy: String(s.crossOriginOpenerPolicy ?? ''),
    hstsSeconds: Number(s.hstsSeconds) || 0,
    hstsIncludeSubdomains: toBool(s.hstsIncludeSubdomains, true),
    hstsPreload: toBool(s.hstsPreload, false),
    trustProxy: toBool(s.trustProxy, false),
  }
}

/** The request URL as the client sees it (honours X-Forwarded-* only with `trustProxy`). */
export function getPublicRequestURL(event: H3Event): URL {
  const trust = useSecuritySettings().trustProxy
  return getRequestURL(event, { xForwardedHost: trust, xForwardedProto: trust })
}

export function isHttpsRequest(event: H3Event): boolean {
  return getPublicRequestURL(event).protocol === 'https:'
}

/** Origins allowed to make state-changing requests: this host, NUXT_BETTER_AUTH_URL and trusted origins. */
export function trustedRequestOrigins(): string[] {
  const settings = useSecuritySettings()
  const authOrigin = toOrigin(useRuntimeConfig().betterAuth.url)
  return [...(authOrigin ? [authOrigin] : []), ...settings.trustedOrigins.map(o => toOrigin(o) ?? o)]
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
