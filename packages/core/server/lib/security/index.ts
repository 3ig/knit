/**
 * Security primitives (Django SecurityMiddleware, CsrfViewMiddleware, XFrameOptionsMiddleware and
 * the 6.0 CSP middleware). Framework-agnostic: the Nitro middleware/plugin and `manage check
 * --deploy` both use these.
 */

export interface SecuritySettings {
  csrf: boolean
  trustedOrigins: string[]
  csrfExempt: string[]
  csp: boolean
  cspReportOnly: boolean
  cspExtra: string
  frameOptions: string
  referrerPolicy: string
  crossOriginOpenerPolicy: string
  hstsSeconds: number
  hstsIncludeSubdomains: boolean
  hstsPreload: boolean
  trustProxy: boolean
}

/** Accepts a list or a comma/space separated string (env vars). */
export function parseList(value: string | readonly string[] | undefined | null): string[] {
  if (!value) return []
  const items = typeof value === 'string' ? value.split(/[\s,]+/) : value
  return items.map(v => v.trim()).filter(Boolean)
}

/** Normalises `https://Example.com/path` → `https://example.com`; invalid input → null. */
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

/** Env-style booleans: `false`, `0`, `off`, `no`, `never` are false. */
export function toBool(value: unknown, fallback: boolean): boolean {
  if (typeof value === 'boolean') return value
  if (typeof value === 'number') return value !== 0
  if (typeof value !== 'string' || value === '') return fallback
  return !['false', '0', 'off', 'no', 'never'].includes(value.trim().toLowerCase())
}

export const UNSAFE_METHODS: ReadonlySet<string> = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

export interface CsrfRequest {
  method: string
  path: string
  /** Lower-cased header lookup. */
  header: (name: string) => string | undefined
  /** Origin of the request as the server sees it, e.g. `http://localhost:3000`. */
  requestOrigin: string
}

export interface CsrfOptions {
  trustedOrigins: readonly string[]
  exempt: readonly string[]
}

export type CsrfVerdict = { ok: true } | { ok: false, reason: string }

/**
 * Origin-based CSRF protection (the modern equivalent of Django's CSRF token check, as in
 * Django 5.x's Origin verification and Go 1.25's CrossOriginProtection):
 * - safe methods, non-`/api/` paths, BetterAuth's `/api/auth/` (it has its own origin check)
 *   and exempt prefixes pass;
 * - requests without cookies carry no ambient credentials, so they pass;
 * - `Sec-Fetch-Site: same-origin | none` passes; `cross-site`/`same-site` must come from a trusted origin;
 * - without Fetch Metadata, an `Origin` header must match the request origin or a trusted origin;
 * - with neither header (curl, server-to-server) the request passes.
 */
export function checkCsrf(req: CsrfRequest, options: CsrfOptions): CsrfVerdict {
  if (!UNSAFE_METHODS.has(req.method.toUpperCase())) return { ok: true }
  if (!req.path.startsWith('/api/') || req.path.startsWith('/api/auth/')) return { ok: true }
  if (options.exempt.some(prefix => req.path.startsWith(prefix))) return { ok: true }
  if (!req.header('cookie')) return { ok: true }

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

/** 128-bit random nonce, base64. */
export function generateNonce(): string {
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  let binary = ''
  for (const b of bytes) binary += String.fromCharCode(b)
  return btoa(binary)
}

export interface CspContext {
  nonce: string
  dev: boolean
  https: boolean
  frameOptions: string
  extra: string
}

/** Parses `name src src; name2 src` into an ordered map. */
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
 * Default policy: nonce-based scripts (works with Nuxt SSR, the color-mode script and the
 * payload), inline styles allowed (Vue style bindings, Nuxt UI theme variables need them),
 * no plugins, no framing. Dev adds what Vite HMR and DevTools need.
 */
export function buildCsp(ctx: CspContext): string {
  const frameAncestors = ctx.frameOptions.toUpperCase() === 'DENY' ? "'none'" : "'self'"
  const directives = new Map<string, string[]>([
    ['default-src', ["'self'"]],
    ['script-src', ["'self'", `'nonce-${ctx.nonce}'`, ...(ctx.dev ? ["'unsafe-eval'"] : [])]],
    ['style-src', ["'self'", "'unsafe-inline'"]],
    ['img-src', ["'self'", 'data:', 'blob:']],
    ['font-src', ["'self'", 'data:']],
    ['connect-src', ["'self'", ...(ctx.dev ? ['ws:', 'wss:'] : [])]],
    ['media-src', ["'self'", 'blob:']],
    ['worker-src', ["'self'", 'blob:']],
    ['object-src', ["'none'"]],
    ['base-uri', ["'self'"]],
    ['form-action', ["'self'"]],
    ['frame-ancestors', [frameAncestors]],
  ])
  if (ctx.dev) directives.set('frame-src', ["'self'"])
  for (const [name, sources] of parseCspDirectives(ctx.extra)) {
    const current = directives.get(name) ?? []
    directives.set(name, [...current, ...sources.filter(s => !current.includes(s))])
  }
  if (ctx.https && !ctx.dev) directives.set('upgrade-insecure-requests', [])
  return [...directives].map(([name, sources]) => [name, ...sources].join(' ')).join('; ')
}

const NONCE_TAG_RE = /<(script|style|link)\b(?![^>]*\snonce=)([^>]*)>/gi

/** Adds `nonce` to every `<script>`, `<style>` and script/style `<link>` tag in an HTML fragment. */
export function injectNonce(html: string, nonce: string): string {
  return html.replace(NONCE_TAG_RE, (tag, name: string, attrs: string) => {
    if (name.toLowerCase() === 'link' && !/\brel=["']?(?:modulepreload|preload|stylesheet)/i.test(attrs)) return tag
    return `<${name} nonce="${nonce}"${attrs}>`
  })
}

export interface HeaderContext {
  dev: boolean
  https: boolean
}

/** Static security headers for every response (CSP is added separately for HTML). */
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

/** DENY in production; dev relaxes DENY to SAMEORIGIN so Nuxt DevTools can frame the app. */
export function effectiveFrameOptions(settings: SecuritySettings, dev: boolean): string {
  const value = (settings.frameOptions || '').toUpperCase()
  if (!value) return ''
  return dev && value === 'DENY' ? 'SAMEORIGIN' : value
}
