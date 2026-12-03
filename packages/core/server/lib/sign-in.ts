/**
 * Sign-in options derived from Knit's settings: what the public options endpoint returns, which
 * BetterAuth routes a turned-off feature refuses, and the CSP sources enabled providers need.
 * Framework-agnostic (no Nitro imports), so the CLI and unit tests use it too.
 */
import type { KnitConfig } from '../../shared/config-schema'
import { OIDC_PROVIDER_ID, SOCIAL_PROVIDER_INFO, SOCIAL_PROVIDERS, type SignInOptions } from '../../shared/sign-in'

/** The sign-in methods the settings turn on, for `GET /api/_knit/auth/options` (no secrets). */
export function signInOptionsFrom(config: KnitConfig): SignInOptions {
  const auth = config.knit.auth
  const providers = SOCIAL_PROVIDERS
    .filter(id => auth.providers[id].clientId && auth.providers[id].clientSecret)
    .map(id => ({ id, label: SOCIAL_PROVIDER_INFO[id].label, icon: SOCIAL_PROVIDER_INFO[id].icon }))
  const oidc = auth.oidc.discoveryUrl && auth.oidc.clientId ? { label: auth.oidc.label || 'Single sign-on' } : null
  return { providers, oidc, twoFactor: auth.twoFactor, passkeys: auth.passkeys, organizations: auth.organizations.enabled, apiTokens: auth.apiTokens.enabled ? auth.apiTokens.create : false }
}

/** Provider ids `signIn.social` accepts with these options (`github`, …, `oidc`). */
export function enabledProviderIds(options: SignInOptions): string[] {
  return [...options.providers.map(p => p.id), ...(options.oidc ? [OIDC_PROVIDER_ID] : [])]
}

/** Two-factor routes that set it up; the ones that verify a code or turn it off stay, so a user enrolled earlier can still sign in. */
const TWO_FACTOR_ENROL_ROUTES = new Set(['/two-factor/enable', '/two-factor/get-totp-uri', '/two-factor/generate-backup-codes'])
/** Email one-time codes are not configured: always refused. */
const TWO_FACTOR_OTP_ROUTES = new Set(['/two-factor/send-otp', '/two-factor/verify-otp'])
/** Routes whose body names a provider. */
const PROVIDER_ROUTES = new Set(['/sign-in/social', '/link-social'])

/** True when `route` is `prefix` or a path below it. */
function below(route: string, prefix: string): boolean {
  return route === prefix || route.startsWith(`${prefix}/`)
}

/** True when `route` (a path below `/api/auth`) names a provider in its body and must be checked with `refusedAuthRoute`. */
export function routeNamesProvider(route: string): boolean {
  return PROVIDER_ROUTES.has(comparable(route))
}

/**
 * The path below `basePath` exactly as BetterAuth will route it, or `null` when the request must be
 * refused (404) because its path is not written in plain form.
 *
 * BetterAuth routes the path of a parsed URL, in which `.` and `..` segments (also written `%2e`),
 * backslashes and control characters are already resolved, while the server matched the path as it
 * was sent. A refusal decided on the sent path would then miss `/api/auth/./admin/list-users`. So the
 * path is parsed the same way here, and anything that parsing changes is refused, together with
 * empty segments and percent-encoded characters that are legal in a path without encoding (which
 * could spell a refused route another way).
 * @param rawPath The request path as sent, with or without its query string.
 * @param basePath Where BetterAuth is mounted.
 * @example
 * authRoutePath('/api/auth/organization/create?x=1') // '/organization/create'
 * authRoutePath('/api/auth/./organization/create')   // null
 */
export function authRoutePath(rawPath: string, basePath = '/api/auth'): string | null {
  const raw = rawPath.split(/[?#]/)[0] ?? ''
  if (!raw.startsWith('/') || raw.startsWith('//')) return null
  let pathname: string
  try {
    pathname = new URL(`http://knit.invalid${raw}`).pathname
  }
  catch {
    return null
  }
  if (pathname !== raw || pathname.includes('//')) return null
  if (pathname !== basePath && !pathname.startsWith(`${basePath}/`)) return null
  // A malformed escape, or an encoded letter, digit, dot or slash: none has a reason to be in an auth route.
  if (/%(?![0-9a-f]{2})/i.test(pathname)) return null
  const plain = pathname.replace(/%[0-9a-f]{2}/gi, (escape) => {
    const char = String.fromCharCode(Number.parseInt(escape.slice(1), 16))
    return /[\w\-.~/\\]/.test(char) ? char : escape
  })
  if (plain !== pathname) return null
  return pathname.slice(basePath.length)
}

/** `route` as the refusals compare it: lower-cased, without trailing slashes. */
function comparable(route: string): string {
  return route.toLowerCase().replace(/\/+$/, '')
}

/**
 * Why a BetterAuth route is refused because its feature is turned off, or `null` when it may run.
 * @param path The path below `/api/auth` (from `authRoutePath()`), e.g. `/two-factor/enable`.
 * @param options The site's sign-in options.
 * @param provider The `provider` of a `/sign-in/social` or `/link-social` request.
 */
export function refusedAuthRoute(path: string, options: SignInOptions, provider?: unknown): string | null {
  const route = comparable(path)
  if (TWO_FACTOR_OTP_ROUTES.has(route)) return 'Email one-time codes are not enabled.'
  if (options.twoFactor === 'off' && TWO_FACTOR_ENROL_ROUTES.has(route)) return 'Two-factor authentication is turned off (NUXT_KNIT_AUTH_TWO_FACTOR=off).'
  if (!options.passkeys && below(route, '/passkey')) return 'Passkeys are turned off (NUXT_KNIT_AUTH_PASSKEYS=false).'
  if (!options.organizations && below(route, '/organization')) return 'Organizations are turned off (NUXT_KNIT_AUTH_ORGANIZATIONS_ENABLED=false).'
  if (PROVIDER_ROUTES.has(route) && !enabledProviderIds(options).includes(String(provider ?? ''))) {
    return `Sign-in with "${String(provider ?? '')}" is not enabled.`
  }
  return null
}

/** CSP sources for the profile pictures of the enabled providers, e.g. `img-src https://avatars.githubusercontent.com`; empty when none. */
export function signInCspSources(config: KnitConfig): string {
  const auth = config.knit.auth
  const hosts = SOCIAL_PROVIDERS
    .filter(id => auth.providers[id].clientId && auth.providers[id].clientSecret)
    .flatMap(id => SOCIAL_PROVIDER_INFO[id].avatarHosts)
  return hosts.length ? `img-src ${[...new Set(hosts)].join(' ')}` : ''
}

/**
 * BetterAuth's own admin routes (`/admin/set-role`, `/admin/impersonate-user`, …) are not served
 * over HTTP: they would skip Knit's admin checks (two-factor for staff) and its history. Knit calls
 * them server-side (`auth.api.*`) from the admin's actions. Only stopping an impersonation, which the
 * impersonated session does from the site's banner, stays open.
 */
export function isRefusedAdminRoute(path: string): boolean {
  const route = comparable(path)
  return below(route, '/admin') && route !== '/admin/stop-impersonating'
}

/**
 * The client IP for rate limiting. Behind a trusted proxy, the address that proxy appended last to
 * `X-Forwarded-For` (the rightmost entry): the leftmost entries come from the client and can be forged
 * to get a fresh rate-limit bucket on every request.
 */
export function clientIp(forwardedFor: string | undefined, socketIp: string | undefined, trustProxy: boolean): string {
  if (trustProxy && forwardedFor) {
    const last = forwardedFor.split(',').map(part => part.trim()).filter(Boolean).at(-1)
    if (last) return last
  }
  return socketIp ?? ''
}
