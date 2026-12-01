/**
 * Request paths as they appear in logs: no secrets. Query strings carry tokens and OAuth codes
 * (`/api/auth/verify-email?token=…`, `/api/auth/callback/github?code=…&state=…`), and some routes
 * carry a token in the path (`/api/auth/reset-password/<token>`).
 */

/** Query keys kept in logged paths (their values tell what was asked for, never who). */
const SAFE_QUERY_KEYS = new Set(['page', 'limit', 'offset', 'sort', 'order', 'ordering', 'pageSize', 'perPage', 'format'])

/** Placeholder for a removed secret. */
export const REDACTED = '[redacted]'

/** Path patterns whose captured segment is a secret; the capture is replaced with `[redacted]`. */
const TOKEN_SEGMENTS: readonly RegExp[] = [
  // BetterAuth: the password-reset link (`/reset-password/:token`).
  /^(\/api\/auth\/reset-password\/)([^/]+)/,
]

/**
 * `path` for a log line: the query string keeps only harmless keys (pagination, sorting), and
 * token segments of known routes are masked.
 * @example
 * sanitizeRequestPath('/api/auth/reset-password/abc123?callbackURL=%2F') // '/api/auth/reset-password/[redacted]'
 * sanitizeRequestPath('/api/r/posts?page=2&q=alice')                     // '/api/r/posts?page=2'
 */
export function sanitizeRequestPath(path: string): string {
  const index = path.indexOf('?')
  let pathname = index === -1 ? path : path.slice(0, index)
  for (const pattern of TOKEN_SEGMENTS) pathname = pathname.replace(pattern, `$1${REDACTED}`)
  if (index === -1) return pathname
  const kept: string[] = []
  for (const pair of path.slice(index + 1).split('&')) {
    const key = pair.split('=')[0] ?? ''
    if (SAFE_QUERY_KEYS.has(key)) kept.push(pair)
  }
  return kept.length ? `${pathname}?${kept.join('&')}` : pathname
}
