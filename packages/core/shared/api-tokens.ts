/**
 * API tokens as the account page sees them (JSON from `/api/_knit/tokens`). No imports: the
 * browser and the server both use it.
 */

/** One token in a list: never the token itself. */
export interface ApiTokenSummary {
  id: string
  /** The label its owner gave it. */
  name: string
  /** The first characters of the token, to tell tokens apart. */
  start: string
  /** Permission codenames the token is narrowed to; `null` is everything its user may do. */
  permissions: string[] | null
  /** ISO date; `null` never expires. */
  expiresAt: string | null
  /** ISO date of the last request made with it (updated at most once a minute); `null` never used. */
  lastUsedAt: string | null
  /** ISO date. */
  createdAt: string
}

/** What `GET /api/_knit/tokens` returns. */
export interface ApiTokenList {
  tokens: ApiTokenSummary[]
  /** Whether this user may create tokens (`knit.auth.apiTokens.create`). */
  canCreate: boolean
  /** The permissions this user holds: what a new token can be narrowed to. */
  permissions: string[]
  /** The longest a token may live, in days; 0 is no limit. */
  maxLifetime: number
}

/** The body of `POST /api/_knit/tokens`. */
export interface ApiTokenCreateInput {
  name: string
  /** Narrow the token to these permissions; omit or `null` for everything you may do. */
  permissions?: string[] | null
  /** Days until it expires; omit or `null` for no expiry (or the site's longest lifetime). */
  expiresInDays?: number | null
}

/** What `POST /api/_knit/tokens` returns: the summary, and the token itself, shown this once. */
export interface ApiTokenCreated extends ApiTokenSummary {
  token: string
}
