/**
 * Security primitives: security headers, origin-based CSRF protection and the Content-Security-Policy.
 * Framework-agnostic: the Nitro middleware/plugin and `manage check --deploy` both use these.
 */

/** Knit's security settings (`NUXT_KNIT_SECURITY_*`), as the middleware and `securityHeaders()` use them. */
export interface SecuritySettings {
  /**
   * Reject cross-site, cookie-authenticated POST, PUT, PATCH and DELETE requests to `/api/**` and
   * to every `defineEndpoint()` route, wherever it is mounted.
   * @default true
   */
  csrf: boolean
  /** More origins allowed to send state-changing requests, e.g. `https://admin.example.com`. */
  trustedOrigins: string[]
  /** Path prefixes the CSRF check skips (webhooks), e.g. `/api/webhooks/`. */
  csrfExempt: string[]
  /**
   * Send a Content-Security-Policy with per-request nonces.
   * @default true
   */
  csp: boolean
  /**
   * Send `Content-Security-Policy-Report-Only` instead of enforcing.
   * @default false
   */
  cspReportOnly: boolean
  /** Extra CSP sources merged into the defaults, e.g. `img-src https://cdn.example.com`. */
  cspExtra: string
  /**
   * `X-Frame-Options`: `DENY`, `SAMEORIGIN` or empty (not sent). Development relaxes `DENY` to `SAMEORIGIN`.
   * @default 'DENY'
   */
  frameOptions: string
  /**
   * `Referrer-Policy`; empty: not sent.
   * @default 'same-origin'
   */
  referrerPolicy: string
  /**
   * `Cross-Origin-Opener-Policy`; empty: not sent.
   * @default 'same-origin'
   */
  crossOriginOpenerPolicy: string
  /**
   * `Strict-Transport-Security` max-age for HTTPS responses in production; `0` turns it off.
   * @default 31536000
   */
  hstsSeconds: number
  /**
   * Add `includeSubDomains` to HSTS.
   * @default true
   */
  hstsIncludeSubdomains: boolean
  /**
   * Add `preload` to HSTS.
   * @default false
   */
  hstsPreload: boolean
  /**
   * Trust `X-Forwarded-Proto` and `X-Forwarded-Host` from a reverse proxy.
   * @default false
   */
  trustProxy: boolean
}

/** @internal Accepts a list or a comma/space separated string (env vars). */
export function parseList(value: string | readonly string[] | undefined | null): string[] {
  if (!value) return []
  const items = typeof value === 'string' ? value.split(/[\s,]+/) : value
  return items.map(v => v.trim()).filter(Boolean)
}

/** @internal Normalises `https://Example.com/path` → `https://example.com`; invalid input → null. */
export function toOrigin(value: string | undefined | null): string | null {
  if (!value) return null
  try {
    const url = new URL(value)
    return url.origin === 'null' ? null : url.origin
  }
  catch {
    return null
  }
}

/** @internal Env-style booleans: `false`, `0`, `off`, `no`, `never` are false. */
export function toBool(value: unknown, fallback: boolean): boolean {
  if (typeof value === 'boolean') return value
  if (typeof value === 'number') return value !== 0
  if (typeof value !== 'string' || value === '') return fallback
  return !['false', '0', 'off', 'no', 'never'].includes(value.trim().toLowerCase())
}

/** @internal The HTTP methods the CSRF check applies to. */
export const UNSAFE_METHODS: ReadonlySet<string> = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

/** @internal The parts of a request `checkCsrf()` looks at. */
export interface CsrfRequest {
  /** HTTP method. */
  method: string
  /** Request path. */
  path: string
  /** Lower-cased header lookup. */
  header: (name: string) => string | undefined
  /** Origin of the request as the server sees it, e.g. `http://localhost:3000`. */
  requestOrigin: string
  /**
   * The request runs a `defineEndpoint()` handler: it is checked wherever the route is mounted
   * (a file under `server/routes/` has no `/api/` prefix).
   */
  endpoint?: boolean
}

/** What `checkCsrf()` checks against. */
export interface CsrfOptions {
  /** Origins besides the request's own that may send state-changing requests. */
  trustedOrigins: readonly string[]
  /** Path prefixes that skip the check. */
  exempt: readonly string[]
  /** API tokens are on (`knit.auth.apiTokens.enabled`): a request carrying one skips the check. */
  apiTokens?: boolean
}

/** @internal What `checkCsrf()` returns: allowed, or blocked with a reason for the log. */
export type CsrfVerdict = { ok: true } | { ok: false, reason: string }

/**
 * @internal
 * Origin-based CSRF protection (an Origin / Sec-Fetch-Site check, which replaces CSRF tokens):
 * - safe methods, paths outside `/api/` that are not a `defineEndpoint()` route, BetterAuth's
 *   `/api/auth/` (it has its own origin check) and exempt prefixes pass;
 * - requests without cookies carry no ambient credentials, so they pass;
 * - with API tokens on, a request carrying one passes: it is authenticated by the token alone;
 * - `Sec-Fetch-Site: same-origin | none` passes; `cross-site`/`same-site` must come from a trusted origin;
 * - without Fetch Metadata, an `Origin` header must match the request origin or a trusted origin;
 * - with neither header (curl, server-to-server) the request passes.
 */
export function checkCsrf(req: CsrfRequest, options: CsrfOptions): CsrfVerdict {
  if (!UNSAFE_METHODS.has(req.method.toUpperCase())) return { ok: true }
  if (!(req.path.startsWith('/api/') || req.endpoint === true) || req.path.startsWith('/api/auth/')) return { ok: true }
  if (options.exempt.some(prefix => req.path.startsWith(prefix))) return { ok: true }
  if (!req.header('cookie')) return { ok: true }
  // Authenticated by an API token, never by its cookies: a browser can't add that header to a
  // cross-site request without a preflight this server doesn't answer.
  if (options.apiTokens && /^Bearer\s+knit_\S+\s*$/i.test(req.header('authorization') ?? '')) return { ok: true }

  const origin = req.header('origin')
  const normalized = origin && origin !== 'null' ? toOrigin(origin) : null
  const trusted = (o: string | null): boolean =>
    !!o && (o === req.requestOrigin || options.trustedOrigins.includes(o))

  const site = req.header('sec-fetch-site')?.toLowerCase()
  if (site) {
    if (site === 'same-origin' || site === 'none') return { ok: true }
    if (trusted(normalized)) return { ok: true }
    return { ok: false, reason: `Cross-site request blocked (Sec-Fetch-Site: ${site}, Origin: ${origin ?? 'none'})` }
  }
  if (origin !== undefined) {
    if (trusted(normalized)) return { ok: true }
    return { ok: false, reason: `Cross-origin request blocked (Origin: ${origin})` }
  }
  return { ok: true }
}

/** @internal 128-bit random nonce, base64. */
export function generateNonce(): string {
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  let binary = ''
  for (const b of bytes) binary += String.fromCharCode(b)
  return btoa(binary)
}

/** @internal What `buildCsp()` needs for one response. */
export interface CspContext {
  /** This response's nonce (`generateNonce()`). */
  nonce: string
  /** Development mode: allows what Vite HMR needs. */
  dev: boolean
  /** Nuxt DevTools is on (`devtools.enabled`); with `dev`, adds `DEVTOOLS_CSP_SOURCES`. */
  devtools?: boolean
  /** The request came over HTTPS; adds `upgrade-insecure-requests` in production. */
  https: boolean
  /** The `X-Frame-Options` setting; `DENY` maps to `frame-ancestors 'none'`, anything else to `'self'`. */
  frameOptions: string
  /** Extra directives merged into the defaults (`SecuritySettings.cspExtra`). */
  extra: string
}

/** @internal Parses `name src src; name2 src` into an ordered map. */
export function parseCspDirectives(value: string): Map<string, string[]> {
  const out = new Map<string, string[]>()
  for (const part of value.split(';')) {
    const [name, ...sources] = part.trim().split(/\s+/)
    if (!name) continue
    const key = name.toLowerCase()
    out.set(key, [...(out.get(key) ?? []), ...sources])
  }
  return out
}

/**
 * @internal
 * What the Nuxt DevTools client loads from other hosts, allowed in development while DevTools is
 * on: its icons come from the Iconify API (and Iconify's fallback hosts when that one is down),
 * tabs of modules show favicons from wherever the module hosts them, and the Icônes tab frames
 * icones.js.org. Every built-in DevTools tab was opened against this list (DevTools 4.3).
 */
export const DEVTOOLS_CSP_SOURCES: Readonly<Record<string, readonly string[]>> = {
  'connect-src': ['https://api.iconify.design', 'https://api.simplesvg.com', 'https://api.unisvg.com'],
  'img-src': ['https:'],
  'frame-src': ['https://icones.js.org'],
}

/**
 * @internal
 * Default policy: nonce-based scripts (works with Nuxt SSR, the color-mode script and the
 * payload), inline styles allowed (Vue style bindings, Nuxt UI theme variables need them),
 * no plugins, no framing. Dev adds what Vite HMR needs, and what Nuxt DevTools loads while it is on.
 * The production policy never depends on `devtools`.
 */
export function buildCsp(ctx: CspContext): string {
  const frameAncestors = ctx.frameOptions.toUpperCase() === 'DENY' ? '\'none\'' : '\'self\''
  const directives = new Map<string, string[]>([
    ['default-src', ['\'self\'']],
    ['script-src', ['\'self\'', `'nonce-${ctx.nonce}'`, ...(ctx.dev ? ['\'unsafe-eval\''] : [])]],
    ['style-src', ['\'self\'', '\'unsafe-inline\'']],
    ['img-src', ['\'self\'', 'data:', 'blob:']],
    ['font-src', ['\'self\'', 'data:']],
    ['connect-src', ['\'self\'', ...(ctx.dev ? ['ws:', 'wss:'] : [])]],
    ['media-src', ['\'self\'', 'blob:']],
    ['worker-src', ['\'self\'', 'blob:']],
    ['object-src', ['\'none\'']],
    ['base-uri', ['\'self\'']],
    ['form-action', ['\'self\'']],
    ['frame-ancestors', [frameAncestors]],
  ])
  if (ctx.dev) directives.set('frame-src', ['\'self\''])
  if (ctx.dev && ctx.devtools) {
    for (const [name, sources] of Object.entries(DEVTOOLS_CSP_SOURCES)) directives.set(name, [...directives.get(name) ?? [], ...sources])
  }
  for (const [name, sources] of parseCspDirectives(ctx.extra)) {
    const current = directives.get(name) ?? []
    directives.set(name, [...current, ...sources.filter(s => !current.includes(s))])
  }
  if (ctx.https && !ctx.dev) directives.set('upgrade-insecure-requests', [])
  return [...directives].map(([name, sources]) => [name, ...sources].join(' ')).join('; ')
}

const NONCE_TAG_RE = /<(script|style|link)\b(?![^>]*\snonce=)([^>]*)>/gi

/** @internal Adds `nonce` to every `<script>`, `<style>` and script/style `<link>` tag in an HTML fragment. */
export function injectNonce(html: string, nonce: string): string {
  return html.replace(NONCE_TAG_RE, (tag, name: string, attrs: string) => {
    if (name.toLowerCase() === 'link' && !/\brel=["']?(?:modulepreload|preload|stylesheet)/i.test(attrs)) return tag
    return `<${name} nonce="${nonce}"${attrs}>`
  })
}

/** @internal What `securityHeaders()` needs for one response. */
export interface HeaderContext {
  /** Development mode: no HSTS, and `DENY` framing relaxed to `SAMEORIGIN`. */
  dev: boolean
  /** The request came over HTTPS (HSTS is only sent then). */
  https: boolean
}

/** @internal Static security headers for every response (CSP is added separately for HTML). */
export function securityHeaders(settings: SecuritySettings, ctx: HeaderContext): Record<string, string> {
  const headers: Record<string, string> = { 'X-Content-Type-Options': 'nosniff' }
  if (settings.referrerPolicy) headers['Referrer-Policy'] = settings.referrerPolicy
  if (settings.crossOriginOpenerPolicy) headers['Cross-Origin-Opener-Policy'] = settings.crossOriginOpenerPolicy
  const frame = effectiveFrameOptions(settings, ctx.dev)
  if (frame) headers['X-Frame-Options'] = frame
  if (ctx.https && !ctx.dev && settings.hstsSeconds > 0) {
    headers['Strict-Transport-Security'] = [
      `max-age=${settings.hstsSeconds}`,
      ...(settings.hstsIncludeSubdomains ? ['includeSubDomains'] : []),
      ...(settings.hstsPreload ? ['preload'] : []),
    ].join('; ')
  }
  return headers
}

/** @internal DENY in production; dev relaxes DENY to SAMEORIGIN so Nuxt DevTools can frame the app. */
export function effectiveFrameOptions(settings: SecuritySettings, dev: boolean): string {
  const value = (settings.frameOptions || '').toUpperCase()
  if (!value) return ''
  return dev && value === 'DENY' ? 'SAMEORIGIN' : value
}
