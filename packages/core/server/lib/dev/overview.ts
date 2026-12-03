/**
 * The Knit DevTools tab's data (dev only): `buildDevOverview()` turns the registries and what the
 * handler read from the database into one `DevOverview`. Pure apart from the model meta lookup, so
 * a unit test can feed it registries directly. `devRequestAllowed()` decides who may read it.
 *
 * @internal
 */
import { timingSafeEqual } from 'node:crypto'
import { getTableName } from 'drizzle-orm'
import type { PgTable } from 'drizzle-orm/pg-core'
import { errorDocsUrl, isKnitErrorCode } from '../../../shared/error-codes'
import { RESOURCE_ACTIONS } from '../../../shared/resources'
import type {
  DevApiRoute,
  DevChannelInfo,
  DevMigrationsInfo,
  DevModelInfo,
  DevOverview,
  DevRoutesManifest,
  RecentError,
  RecentMail,
  RecentTaskRun,
} from '../../../shared/devtools'
import type { RegisteredAdminModel } from '../admin/registry'
import { describeEndpointRule } from '../endpoints/openapi'
import type { EndpointRoute } from '../endpoints/types'
import { getModelMeta } from '../models/registry'
import { columnsOf } from '../models/table'
import type { ResolvedModelMeta } from '../models/types'
import { resolveChannel, type ChannelDefinition, type ChannelRule } from '../realtime/channels'
import { describeRule } from '../resources/openapi'
import type { ResourceDefinition } from '../resources/types'
import type { AnyTask } from '../tasks/registry'

/** Constant-time comparison of a presented token with the dev token (an empty token never matches). */
export function devTokenMatches(given: string | undefined, expected: string): boolean {
  if (!given || !expected || given.length !== expected.length) return false
  return timingSafeEqual(Buffer.from(given), Buffer.from(expected))
}

/** The host name of a `Host` header (`LocalHost:3000` → `localhost`, `[::1]:3000` → `[::1]`), or `null` when it is not one. */
export function hostnameOf(hostHeader: string | undefined): string | null {
  const host = hostHeader?.trim().toLowerCase() ?? ''
  const match = /^([a-z0-9._-]+|\[[0-9a-f:.]+\])(?::\d+)?$/.exec(host)
  return match?.[1] ?? null
}

/** True for a loopback socket address: `127.0.0.0/8`, `::1` and their IPv4-mapped forms. */
export function isLoopbackAddress(address: string | undefined): boolean {
  if (!address) return false
  const plain = address.toLowerCase().replace(/^::ffff:/, '')
  return plain === '::1' || /^127(?:\.\d{1,3}){3}$/.test(plain)
}

/**
 * Where a request to the dev server was addressed, by its `Host` header:
 * `local` (`localhost`, `*.localhost`, `127.0.0.1`, `[::1]`), `allowed` (listed in
 * `knit.dev.allowedHosts`; an entry starting with a dot also covers subdomains) or `other`.
 * A page on another site that points its own name at this machine (DNS rebinding) is `other`.
 */
export function devHostKind(hostHeader: string | undefined, allowedHosts: readonly string[]): 'local' | 'allowed' | 'other' {
  const hostname = hostnameOf(hostHeader)
  if (!hostname) return 'other'
  if (hostname === 'localhost' || hostname.endsWith('.localhost') || hostname === '[::1]' || /^127(?:\.\d{1,3}){3}$/.test(hostname)) return 'local'
  const listed = allowedHosts.some((entry) => {
    const allowed = entry.trim().toLowerCase()
    if (!allowed) return false
    return allowed.startsWith('.') ? hostname === allowed.slice(1) || hostname.endsWith(allowed) : hostname === allowed
  })
  return listed ? 'allowed' : 'other'
}

/** What `devCookieVerdict()` looks at when the DevTools page is loaded. */
export interface DevPageRequest {
  /** The `Host` header. */
  host: string | undefined
  /** The address the request came from (the socket's, not a client-sent header). */
  remoteAddress: string | undefined
  /** The browser's `Sec-Fetch-Site` header. */
  fetchSite: string | undefined
}

/** Whether a load of the DevTools page gets the cookie, or why not. */
export type DevCookieVerdict = 'ok' | 'cross-site' | 'host' | 'remote'

/**
 * Decides whether a load of the DevTools page gets the cookie that lets it read the dev routes:
 * only a navigation or same-origin load, addressed to a local host name from this machine, or to a
 * host listed in `knit.dev.allowedHosts` (from anywhere: listing it is the developer's choice).
 */
export function devCookieVerdict(request: DevPageRequest, allowedHosts: readonly string[]): DevCookieVerdict {
  const site = request.fetchSite?.toLowerCase()
  if (site !== undefined && site !== 'same-origin' && site !== 'none') return 'cross-site'
  const kind = devHostKind(request.host, allowedHosts)
  if (kind === 'other') return 'host'
  if (kind === 'local' && !isLoopbackAddress(request.remoteAddress)) return 'remote'
  return 'ok'
}

/** What `devRequestAllowed()` looks at. */
export interface DevRequestCredentials {
  /** The `x-knit-dev-token` header (the dev bridge: `manage`, the `knit` MCP server). */
  headerToken: string | undefined
  /** The `knit_devtools` cookie, set when the DevTools page loads. */
  cookieToken: string | undefined
  /** The browser's `Sec-Fetch-Site` header; non-browser clients send none. */
  fetchSite: string | undefined
  /** The `Host` header; checked for cookie requests. */
  host: string | undefined
}

/** What `devRequestAllowed()` checks against. */
export interface DevRequestSecrets {
  /** The dev bridge token (`knit.devToken`): valid only as the header. */
  devToken: string
  /** The DevTools page's token (`knit.devToolsToken`): valid only as the cookie. */
  cookieToken: string
  /** `knit.dev.allowedHosts`. */
  allowedHosts: readonly string[]
}

/**
 * True when the request may use the DevTools routes: the dev bridge token in the header from a
 * non-browser client (or a same-origin page), or the page's own token in the cookie on a same-origin
 * browser request addressed to a local or allowed host. The two tokens are different values and
 * neither works in the other's place, so the cookie never gives a client the bridge token. Anything
 * a cross-site page could send, or a page reaching this machine under its own host name, is refused.
 */
export function devRequestAllowed(credentials: DevRequestCredentials, secrets: DevRequestSecrets): boolean {
  const site = credentials.fetchSite?.toLowerCase()
  if (devTokenMatches(credentials.headerToken, secrets.devToken)) return site === undefined || site === 'same-origin'
  if (site !== 'same-origin' || !devTokenMatches(credentials.cookieToken, secrets.cookieToken)) return false
  return devHostKind(credentials.host, secrets.allowedHosts) !== 'other'
}

/** Everything the overview is built from. */
export interface DevOverviewInput {
  /** The merged schema's tables. */
  tables: readonly PgTable[]
  adminModels: readonly RegisteredAdminModel[]
  /** Row count per table name; missing or `null` when the table could not be counted. */
  rowCounts: ReadonlyMap<string, number | null>
  /** Tables whose row count is the database's estimate. Default: none. */
  approximateCounts?: ReadonlySet<string>
  routes: DevRoutesManifest
  resources: readonly ResourceDefinition[]
  /** The resources' URL prefix (`/api/r`). */
  resourcePrefix: string
  endpoints: readonly EndpointRoute[]
  tasks: readonly AnyTask[]
  taskBackend: 'immediate' | 'database'
  queue?: Record<string, number> | undefined
  taskRuns: readonly RecentTaskRun[]
  mail: readonly RecentMail[]
  errors: readonly RecentError[]
  channels: readonly ChannelDefinition[]
  /** Local subscriptions per concrete channel name (`RealtimeBroker.subscriberCounts()`). */
  subscriberCounts: ReadonlyMap<string, number>
  realtimeBackend: string
  /** Migration status, or why it could not be read. */
  migrations: readonly { name: string, applied: boolean }[] | { error: string }
  now?: Date
  /** Model meta lookup; defaults to the model registry. */
  metaOf?: (table: PgTable) => ResolvedModelMeta<PgTable>
}

/** A channel rule in words, like resource rules (`public`, `blog.view_post OR staff`, `custom`). */
export function describeChannelRule(rule: ChannelRule | undefined): string {
  if (rule === undefined) return 'authenticated'
  if (typeof rule === 'function') return 'custom'
  if (Array.isArray(rule)) return (rule as readonly ChannelRule[]).map(describeChannelRule).join(' OR ')
  return rule as string
}

function models(input: DevOverviewInput): DevModelInfo[] {
  const metaOf = input.metaOf ?? getModelMeta
  const adminByTable = new Map(input.adminModels.map(m => [m.tableName, m.slug]))
  return input.tables
    .map((table): DevModelInfo => {
      const name = getTableName(table)
      const meta = metaOf(table)
      return {
        table: name,
        name: meta.verboseName,
        adminSlug: adminByTable.get(name) ?? null,
        fields: Object.keys(columnsOf(table)).length,
        policy: meta.policy !== undefined,
        softDelete: meta.softDelete === undefined ? null : String(meta.softDelete),
        history: Boolean(meta.history),
        search: meta.search === undefined ? null : String(meta.search),
        rows: input.rowCounts.get(name) ?? null,
        rowsApproximate: input.approximateCounts?.has(name) ?? false,
      }
    })
    .sort((a, b) => a.table.localeCompare(b.table))
}

function apiRoutes(input: DevOverviewInput): DevApiRoute[] {
  const endpointByRoute = new Map(input.endpoints.map(e => [`${e.method} ${e.path}`, e.definition.options]))
  return input.routes.handlers
    .map((route): DevApiRoute => {
      const endpoint = endpointByRoute.get(`${route.method} ${route.path}`)
      return {
        ...route,
        ...(endpoint ? { permission: describeEndpointRule(endpoint.permission) } : {}),
        ...(endpoint?.summary ? { summary: endpoint.summary } : {}),
      }
    })
    .sort((a, b) => a.path.localeCompare(b.path) || a.method.localeCompare(b.method))
}

function channels(input: DevOverviewInput): DevOverview['realtime'] {
  const byPattern = new Map<ChannelDefinition, DevChannelInfo['active']>()
  const undeclared: DevChannelInfo['active'] = []
  for (const [name, subscribers] of input.subscriberCounts) {
    if (subscribers <= 0) continue
    // Same resolution as subscribing: an exact declaration wins, then the most specific pattern.
    const best = resolveChannel(name, input.channels)?.definition
    if (!best) undeclared.push({ name, subscribers })
    else byPattern.set(best, [...(byPattern.get(best) ?? []), { name, subscribers }])
  }
  const byName = (a: { name: string }, b: { name: string }): number => a.name.localeCompare(b.name)
  return {
    backend: input.realtimeBackend,
    channels: input.channels
      .map((definition): DevChannelInfo => {
        const active = (byPattern.get(definition) ?? []).sort(byName)
        return {
          name: definition.name,
          ...(definition.options.description ? { description: definition.options.description } : {}),
          authorize: describeChannelRule(definition.options.authorize),
          subscribers: active.reduce((sum, c) => sum + c.subscribers, 0),
          active,
        }
      })
      .sort(byName),
    undeclared: undeclared.sort(byName),
  }
}

function migrations(input: DevOverviewInput['migrations']): DevMigrationsInfo {
  if ('error' in input) return { entries: [], pending: [], error: input.error }
  const entries = input.map(m => ({ name: m.name, applied: m.applied }))
  return { entries, pending: entries.filter(m => !m.applied).map(m => m.name) }
}

/** The whole DevTools overview from the registries and the counts the handler read. */
export function buildDevOverview(input: DevOverviewInput): DevOverview {
  return {
    generatedAt: (input.now ?? new Date()).toISOString(),
    models: models(input),
    routes: {
      pages: [...input.routes.pages].sort((a, b) => a.path.localeCompare(b.path)),
      api: apiRoutes(input),
      resources: input.resources
        .map(r => ({
          slug: r.slug,
          table: getTableName(r.table),
          url: `${input.resourcePrefix}/${r.slug}`,
          permissions: Object.fromEntries(RESOURCE_ACTIONS.map((action) => {
            const configured = r.options.permissions?.[action]
            return [action, configured === undefined ? (action === 'list' || action === 'retrieve' ? 'public' : 'denied') : describeRule(configured)]
          })),
        }))
        .sort((a, b) => a.slug.localeCompare(b.slug)),
      endpoints: input.endpoints.map(e => ({
        method: e.method,
        path: e.path,
        permission: describeEndpointRule(e.definition.options.permission),
        ...(e.definition.options.summary ? { summary: e.definition.options.summary } : {}),
        ...(e.file === undefined ? {} : { file: e.file }),
      })),
    },
    tasks: {
      backend: input.taskBackend,
      registered: input.tasks.map(({ definition: d }) => ({
        name: d.name,
        ...(d.description ? { description: d.description } : {}),
        ...(d.schedule ? { schedule: d.schedule } : {}),
        ...(d.timezone ? { timezone: d.timezone } : {}),
        ...(d.maxAttempts === undefined ? {} : { maxAttempts: d.maxAttempts }),
      })),
      ...(input.queue ? { queue: input.queue } : {}),
      runs: [...input.taskRuns],
    },
    mail: [...input.mail],
    realtime: channels(input),
    errors: input.errors.map(e => ({ ...e, ...(isKnitErrorCode(e.code) ? { docsUrl: errorDocsUrl(e.code) } : {}) })),
    migrations: migrations(input.migrations),
  }
}
