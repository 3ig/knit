/**
 * Cross-site WebSocket hijacking protection. Browsers attach cookies to WebSocket handshakes from
 * any site and the same-origin policy does not apply to them, so the `Origin` header is checked
 * against the same origins the CSRF guard trusts (this host, `NUXT_BETTER_AUTH_URL`,
 * `NUXT_KNIT_SECURITY_TRUSTED_ORIGINS`).
 */
import { toOrigin } from '../security'

/**
 * @internal
 * True when a handshake with this `Origin` may proceed. No `Origin` (curl, server-to-server
 * clients) carries no ambient browser credentials and is allowed, like the CSRF guard does.
 */
export function isTrustedOrigin(
  origin: string | null | undefined,
  requestOrigin: string,
  trustedOrigins: readonly string[],
): boolean {
  if (origin === null || origin === undefined) return true
  const normalized = origin === 'null' ? null : toOrigin(origin)
  if (!normalized) return false
  return normalized === requestOrigin || trustedOrigins.includes(normalized)
}
