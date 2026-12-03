/**
 * Rate limiting for resources, endpoints and uploads. Framework-agnostic: the server configures
 * it at startup (`plugins/knit-rate-limit.ts`), tests configure it themselves.
 *
 * A limit is a fixed window: at most `max` requests per `window` seconds for one caller. Counts
 * live in a store: `memory` (one process) or `database` (the `knit_rate_limit` table, shared by
 * every instance).
 */
import { sql } from 'drizzle-orm'
import { getLogger } from '../logger'
import type { QueueDatabase } from '../tasks/types'

/**
 * A limit: at most `max` requests per `window` seconds for one caller.
 * @experimental
 */
export interface RateLimitRule {
  /** Requests allowed in one window. */
  max: number
  /**
   * Window length in seconds.
   * @default 60
   */
  window?: number
}

/**
 * What a limited route may set: a rule, or `false` for no limit.
 * @experimental
 */
export type RateLimitOption = RateLimitRule | false

/**
 * The outcome of one `checkRateLimit()` call.
 * @experimental
 */
export interface RateLimitResult {
  /** Whether the request is within the limit. */
  allowed: boolean
  /** The rule's `max`. */
  limit: number
  /** Requests left in this window. */
  remaining: number
  /** When the window ends and the count starts over. */
  resetAt: Date
}

/**
 * Where counts are kept. `hit` adds one to `key`'s count and returns the count and the window's end.
 * @internal
 */
export interface RateLimitStore {
  hit: (key: string, windowSeconds: number) => Promise<{ count: number, resetAt: Date }>
}

/** @internal What `configureRateLimit()` takes. */
export interface RateLimitSettings {
  /** `false` turns every limit off. */
  enabled: boolean
  /** Where counts are kept. */
  store: RateLimitStore
  /** Default requests per minute for one caller: writes to resources and endpoints, uploads, reads. `0` is no limit. */
  defaults: { writes: number, uploads: number, reads: number }
}

/**
 * Counts in this process. Bounded: the oldest windows go first when it is full.
 * @internal
 */
export function memoryRateLimitStore(maxKeys = 50_000): RateLimitStore {
  const windows = new Map<string, { count: number, resetAt: number }>()
  return {
    hit(key, windowSeconds) {
      const now = Date.now()
      let entry = windows.get(key)
      if (!entry || entry.resetAt <= now) {
        if (windows.size >= maxKeys) {
          for (const [k, v] of windows) {
            if (v.resetAt <= now || windows.size >= maxKeys) windows.delete(k)
            if (windows.size < maxKeys * 0.9) break
          }
        }
        entry = { count: 0, resetAt: now + windowSeconds * 1000 }
        windows.set(key, entry)
      }
      entry.count++
      return Promise.resolve({ count: entry.count, resetAt: new Date(entry.resetAt) })
    },
  }
}

/**
 * Counts in the `knit_rate_limit` table, so every instance shares them. One statement per
 * request; the database's clock decides when a window ends.
 * @internal
 */
export function databaseRateLimitStore(db: () => QueueDatabase): RateLimitStore {
  return {
    async hit(key, windowSeconds) {
      const result = await db().execute(sql`
        insert into knit_rate_limit as r (key, count, expires_at)
        values (${key}, 1, now() + make_interval(secs => ${windowSeconds}))
        on conflict (key) do update set
          count = case when r.expires_at <= now() then 1 else r.count + 1 end,
          expires_at = case when r.expires_at <= now() then excluded.expires_at else r.expires_at end
        returning count, expires_at`)
      const rows = (Array.isArray(result) ? result : (result as { rows: unknown[] }).rows) as { count: number, expires_at: Date | string }[]
      const row = rows[0]!
      return { count: Number(row.count), resetAt: new Date(row.expires_at) }
    },
  }
}

/**
 * Deletes windows that have ended; returns how many. The core task `knit.prune-rate-limits` runs it.
 * @internal
 */
export async function pruneRateLimits(db: QueueDatabase): Promise<number> {
  const result = await db.execute(sql`delete from knit_rate_limit where expires_at <= now() returning key`)
  const rows = (Array.isArray(result) ? result : (result as { rows: unknown[] }).rows)
  return rows.length
}

const OFF: RateLimitSettings = { enabled: false, store: memoryRateLimitStore(), defaults: { writes: 0, uploads: 0, reads: 0 } }
let settings: RateLimitSettings = OFF
let warned = 0

/**
 * Sets up rate limiting for this process. The server calls it at startup from the
 * `knit.rateLimit.*` settings; a test calls it to turn limits on with a store of its own.
 * @example
 * configureRateLimit({ enabled: true, store: memoryRateLimitStore(), defaults: { writes: 120, uploads: 30, reads: 0 } })
 * @internal
 */
export function configureRateLimit(next: RateLimitSettings): void {
  settings = next
}

/** @internal The settings in effect. */
export function rateLimitSettings(): RateLimitSettings {
  return settings
}

/**
 * @internal
 * The rule for a kind of request: the route's own option when it has one, else the default per
 * minute. `undefined` means no limit.
 */
export function resolveRateLimit(option: RateLimitOption | undefined, kind: keyof RateLimitSettings['defaults']): Required<RateLimitRule> | undefined {
  if (!settings.enabled || option === false) return undefined
  if (option) return option.max > 0 ? { max: option.max, window: Math.max(1, option.window ?? 60) } : undefined
  const perMinute = settings.defaults[kind]
  return perMinute > 0 ? { max: perMinute, window: 60 } : undefined
}

/**
 * Counts one request against `key` and says whether it is within `rule`. When the store fails
 * (the database is down, the table is missing) the request is allowed and the error is logged:
 * a broken limiter must not take the site down.
 * @experimental
 * @example
 * const result = await checkRateLimit(`export:${user.id}`, { max: 5, window: 3600 })
 * if (!result.allowed) throw createError({ statusCode: 429, statusMessage: 'Too many exports' })
 */
export async function checkRateLimit(key: string, rule: RateLimitRule): Promise<RateLimitResult> {
  const window = Math.max(1, rule.window ?? 60)
  try {
    const { count, resetAt } = await settings.store.hit(`${key}|${window}`, window)
    return { allowed: count <= rule.max, limit: rule.max, remaining: Math.max(0, rule.max - count), resetAt }
  }
  catch (error) {
    // Once a minute at most: every request would log otherwise.
    if (Date.now() - warned > 60_000) {
      warned = Date.now()
      getLogger('rate-limit').warn(`The rate limit store failed, so requests are not being limited: ${error instanceof Error ? error.message : String(error)}. If the knit_rate_limit table is missing, run \`pnpm manage makemigrations\` and \`pnpm manage migrate\`.`)
    }
    return { allowed: true, limit: rule.max, remaining: rule.max, resetAt: new Date(Date.now() + window * 1000) }
  }
}

/**
 * Thrown when a caller is over a limit: a 429 with `data.retryAfter` (seconds). h3 recognises it
 * by the static flag, as it does the model errors.
 * @experimental
 */
export class RateLimitError extends Error {
  static readonly __h3_error__ = true
  readonly statusCode = 429
  readonly statusMessage = 'Too many requests'
  readonly fatal = false
  readonly unhandled = false
  readonly data: { retryAfter: number }

  constructor(readonly result: RateLimitResult) {
    const retryAfter = Math.max(1, Math.ceil((result.resetAt.getTime() - Date.now()) / 1000))
    super(`Too many requests. Try again in ${retryAfter} second${retryAfter === 1 ? '' : 's'}.`)
    this.name = 'RateLimitError'
    this.data = { retryAfter }
  }

  toJSON(): { message: string, statusCode: number, statusMessage: string, data: { retryAfter: number } } {
    return { message: this.message, statusCode: this.statusCode, statusMessage: this.statusMessage, data: this.data }
  }
}

/** @internal The `RateLimit-*` and `Retry-After` response headers for a result. */
export function rateLimitHeaders(result: RateLimitResult): Record<string, string> {
  const seconds = Math.max(0, Math.ceil((result.resetAt.getTime() - Date.now()) / 1000))
  return {
    'ratelimit-limit': String(result.limit),
    'ratelimit-remaining': String(result.remaining),
    'ratelimit-reset': String(seconds),
    ...(result.allowed ? {} : { 'retry-after': String(Math.max(1, seconds)) }),
  }
}
