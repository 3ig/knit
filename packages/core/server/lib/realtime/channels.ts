/**
 * Channel declarations and authorization.
 *
 *   // <layer>/server/channels/comments.ts
 *   export default defineChannel('comments:post:{id}', { authorize: 'public' })
 *
 * Every layer's `server/channels/*.ts` is discovered into `#knit/channels`; only exported
 * definitions register. A subscription to a name that matches no declared channel is denied.
 */
import { accessHasPerm, NO_ACCESS, type AuthAccess } from '../../../shared/auth'
import type { KnitChannelParams, KnitPermissionInput, KnitPermissionRule } from '../../../shared/knit-types'
import type { RealtimeEnvelope } from '../../../shared/realtime'
import type { ResourceLevel } from '../../../shared/resources'
import type { AuthSession } from '../auth'
import type { ActorOrganization } from '../models'
import { compileChannelPattern, type ChannelPattern } from './patterns'
import { broadcastAllowed } from './model'

type MaybePromise<T> = T | Promise<T>

/**
 * Marks a `broadcastModel()` message, so any process that delivers it (a replay, another instance
 * through the postgres backend) can apply the model's row-level policy. Server-side only: it is
 * removed before a message is sent to a subscriber.
 */
export interface RealtimeModelMarker {
  /** The table name (`getTableName`). */
  table: string
  /** The primary key's property name. */
  key: string
  /** The row's primary key value. */
  id: string | number
  /** Whether the model had a row-level policy when the message was published. */
  policy: boolean
}

/**
 * A message as the broker passes it around: what subscribers receive, plus `model` on
 * `broadcastModel()` messages (never sent to subscribers).
 */
export type RealtimeMessage<T = unknown> = RealtimeEnvelope<T> & { model?: RealtimeModelMarker }

/**
 * Narrows a decoded `model` marker, or `undefined`.
 * @internal
 */
export function parseModelMarker(value: unknown): RealtimeModelMarker | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const { table, key, id, policy } = value as Record<string, unknown>
  if (typeof table !== 'string' || typeof key !== 'string' || typeof policy !== 'boolean') return undefined
  if (typeof id !== 'string' && typeof id !== 'number') return undefined
  return { table, key, id, policy }
}

/** The message without server-side fields, as a subscriber receives it. */
function toEnvelope(message: RealtimeMessage): RealtimeMessage {
  if (!message.model) return message
  const envelope = { ...message }
  delete envelope.model
  return envelope
}

/**
 * The request behind a subscription. For SSE it is the h3 event; for WebSocket subscriptions it
 * is the upgrade request (`path` and `headers` only).
 */
export interface ChannelEvent {
  /** Request path, including the query string. */
  path: string
  /** Request headers. */
  headers: Headers
}

/** What `authorize` rules and `filter` receive. `Params` comes from the pattern's `{name}` segments. */
export interface ChannelContext<Params = Record<string, string>> {
  /** The concrete channel name, e.g. `comments:post:3`. */
  channel: string
  /** Pattern parameters, e.g. `{ id: '3' }` for `comments:post:{id}`. */
  params: Params
  /** `null` when signed out (banned users count as signed out). */
  session: AuthSession | null
  /** The signed-in user, or `null`. */
  user: AuthSession['user'] | null
  /** The user's staff/superuser flags and permissions (empty when signed out). */
  access: AuthAccess
  /** True if the user holds the permission; superusers hold every permission. */
  can: (perm: KnitPermissionInput) => boolean
  /** The session's active organization and the user's role in it, or `null` (see docs/organizations.md). */
  organization: ActorOrganization | null
  /** The request behind the subscription. */
  event: ChannelEvent
}

/**
 * Who may subscribe; the same vocabulary as resource permissions:
 * `'public' | 'authenticated' | 'staff' | 'superuser' | '<app>.<perm>' | (ctx) => boolean`,
 * or an array (allowed if any entry allows).
 */
export type ChannelRule<Params = Record<string, string>>
  = | ResourceLevel
    | KnitPermissionRule
    | ((ctx: ChannelContext<Params>) => MaybePromise<boolean>)
    | readonly ChannelRule<Params>[]

/**
 * @internal
 * Per-subscriber delivery decision: `true` delivers the message, `false`/`null`/`undefined` drops
 * it, and an object delivers a replacement (e.g. a redacted payload or a different event name).
 */
export type ChannelFilterResult = boolean | null | undefined | { event?: string, data?: unknown }

/** What `defineChannel()` takes besides the name. */
export interface ChannelOptions<Params = Record<string, string>> {
  /**
   * Who may subscribe.
   * @default 'authenticated'
   */
  authorize?: ChannelRule<Params>
  /** Runs for every message and subscriber; use it to hide data some subscribers may not see. */
  filter?: (message: RealtimeMessage, ctx: ChannelContext<Params>) => MaybePromise<ChannelFilterResult>
  /** Shown in logs and docs. */
  description?: string
}

/** `Name` is the literal pattern (`'comments:post:{id}'`); it ends up as a key of `Knit.Channels`. */
export interface ChannelDefinition<Name extends string = string> {
  /** Always `'knit-channel'`; how Knit recognises channel exports. */
  readonly kind: 'knit-channel'
  /** The pattern as declared. */
  readonly name: Name
  /** The compiled pattern. */
  readonly pattern: ChannelPattern
  /** The options passed to `defineChannel()`. */
  readonly options: ChannelOptions
}

/**
 * Declares a channel (or a family of channels, with `*` / `{param}` segments). Export it.
 * `ctx.params` in `authorize` / `filter` is typed from the pattern's `{name}` segments.
 *
 * @signature function defineChannel(name: string, options?: ChannelOptions): ChannelDefinition
 * @example
 * // layers/blog/server/channels/comments.ts
 * export const announcements = defineChannel('site:announcements', { authorize: 'public' })
 * export const inbox = defineChannel('inbox:{userId}', {
 *   authorize: ctx => ctx.user?.id === ctx.params.userId,
 * })
 * export const moderation = defineChannel('moderation', { authorize: 'blog.change_comment' })
 */
export function defineChannel<const Name extends string>(name: Name, options: ChannelOptions<KnitChannelParams<Name>> = {}): ChannelDefinition<Name> {
  // At runtime the params are always a string record; the pattern only narrows their type.
  return { kind: 'knit-channel', name, pattern: compileChannelPattern(name), options: options as ChannelOptions }
}

/**
 * True when `value` was made by `defineChannel()`.
 * @internal
 */
export function isChannel(value: unknown): value is ChannelDefinition {
  return typeof value === 'object' && value !== null && (value as { kind?: unknown }).kind === 'knit-channel'
}

const REGISTRY_KEY = Symbol.for('knit.realtime.channels')

/** On globalThis so duplicated module instances (HMR, several bundles) share one registry. */
function registry(): Map<string, ChannelDefinition> {
  const g = globalThis as typeof globalThis & { [REGISTRY_KEY]?: Map<string, ChannelDefinition> }
  return (g[REGISTRY_KEY] ??= new Map())
}

/**
 * Registers one channel; a later definition with the same pattern replaces the earlier one.
 * @internal
 */
export function registerChannel(definition: ChannelDefinition): void {
  registry().set(definition.name, definition)
}

/**
 * Registers every channel exported by the given modules (the `#knit/channels` barrel).
 * @internal
 */
export function registerChannelModules(modules: Record<string, Record<string, unknown>>): number {
  let count = 0
  for (const mod of Object.values(modules)) {
    const seen = new Set<unknown>()
    for (const value of Object.values(mod)) {
      if (!isChannel(value) || seen.has(value)) continue
      seen.add(value)
      registerChannel(value)
      count++
    }
  }
  return count
}

/** Every registered channel declaration. */
export function getChannels(): ChannelDefinition[] {
  return [...registry().values()]
}

/** @internal Empties the registry (tests). */
export function clearChannels(): void {
  registry().clear()
}

/** @internal A concrete channel name matched to its declaration, as `resolveChannel()` returns it. */
export interface ResolvedChannel {
  /** The matching declaration. */
  definition: ChannelDefinition
  /** Values of the pattern's `{name}` segments. */
  params: Record<string, string>
}

/**
 * @internal
 * The declared channel `name` belongs to: an exact declaration wins, then the pattern with the
 * most literal segments, then the first registered. `null` when nothing matches.
 */
export function resolveChannel(name: string, channels: readonly ChannelDefinition[] = getChannels()): ResolvedChannel | null {
  let best: ResolvedChannel | null = null
  for (const definition of channels) {
    const params = definition.pattern.match(name)
    if (!params) continue
    if (definition.pattern.exact) return { definition, params }
    if (!best || definition.pattern.specificity > best.definition.pattern.specificity) best = { definition, params }
  }
  return best
}

/** @internal Builds the context for a subscription. Banned users are treated as signed out. */
export function createChannelContext(
  channel: string,
  params: Record<string, string>,
  session: AuthSession | null,
  event: ChannelEvent,
  organization: ActorOrganization | null = null,
): ChannelContext {
  const active = session && !session.user.banned ? session : null
  const access = active?.access ?? NO_ACCESS
  return {
    channel,
    params,
    session: active,
    user: active?.user ?? null,
    access,
    can: perm => Boolean(active) && accessHasPerm(access, perm),
    organization: active ? organization : null,
    event,
  }
}

/** @internal Evaluates one rule. Arrays are "any of"; unknown strings without a dot deny. */
export async function checkChannelRule(rule: ChannelRule, ctx: ChannelContext): Promise<boolean> {
  if (typeof rule === 'function') return Boolean(await rule(ctx))
  if (Array.isArray(rule)) {
    for (const entry of rule as readonly ChannelRule[]) {
      if (await checkChannelRule(entry, ctx)) return true
    }
    return false
  }
  const signedIn = Boolean(ctx.user)
  switch (rule) {
    case 'public':
      return true
    case 'authenticated':
      return signedIn
    case 'staff':
      return signedIn && ctx.access.isStaff
    case 'superuser':
      return signedIn && ctx.access.isSuperuser
    default:
      return signedIn && typeof rule === 'string' && rule.includes('.') && accessHasPerm(ctx.access, rule)
  }
}

/** @internal What `authorizeChannel()` resolves with: the definition and context, or an HTTP status and message. */
export type ChannelVerdict
  = | { ok: true, definition: ChannelDefinition, ctx: ChannelContext }
    | { ok: false, status: 400 | 401 | 403, message: string }

/**
 * @internal
 * Decides whether `session` may subscribe to `name`. Unknown and invalid names are denied; a
 * denied signed-out visitor gets 401 (sign in might help), a signed-in user 403. A rule that throws
 * denies, unless `options.rethrow` is set: a re-check of an open subscription then tells "could not
 * be decided" from "no longer allowed".
 */
export async function authorizeChannel(
  name: string,
  session: AuthSession | null,
  event: ChannelEvent,
  channels?: readonly ChannelDefinition[],
  organization: ActorOrganization | null = null,
  options: { rethrow?: boolean } = {},
): Promise<ChannelVerdict> {
  const resolved = resolveChannel(name, channels)
  if (!resolved) return { ok: false, status: 403, message: `Unknown channel "${name.slice(0, 200)}"` }
  const ctx = createChannelContext(name, resolved.params, session, event, organization)
  let allowed: boolean
  try {
    allowed = await checkChannelRule(resolved.definition.options.authorize ?? 'authenticated', ctx)
  }
  catch (error) {
    if (options.rethrow) throw error
    allowed = false
  }
  if (allowed) return { ok: true, definition: resolved.definition, ctx }
  return ctx.user
    ? { ok: false, status: 403, message: `Not allowed to subscribe to "${name}"` }
    : { ok: false, status: 401, message: 'Authentication required' }
}

/** @internal Applies the channel's `filter` for one subscriber: the message to send, or `null` to skip it. */
export async function filterForSubscriber(
  definition: ChannelDefinition,
  message: RealtimeMessage,
  ctx: ChannelContext,
): Promise<RealtimeMessage | null> {
  // A model broadcast reaches only subscribers the model's row-level policy lets see the row; a row
  // that left their view reaches them as `deleted` with only its primary key.
  const allowed = await broadcastAllowed(message, ctx)
  if (!allowed) return null
  message = toEnvelope(message)
  if (allowed !== true) message = { ...message, event: 'deleted', data: allowed.idOnly }
  const filter = definition.options.filter
  if (!filter) return message
  const result = await filter(message, ctx)
  if (result === true) return message
  if (!result) return null
  return {
    ...message,
    event: result.event ?? message.event,
    data: 'data' in result ? result.data : message.data,
  }
}
