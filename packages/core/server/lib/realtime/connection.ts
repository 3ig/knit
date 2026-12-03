/**
 * One subscriber connection (an SSE stream or a WebSocket), independent of the transport: its
 * subscriptions, an ordered and bounded delivery queue, and periodic re-checks of the session.
 *
 * - Messages are filtered and sent one at a time, in order (channel `filter`s may be async). When
 *   more than `maxQueue` are waiting, the subscriber is too slow: `onOverflow` ends the connection
 *   and the client reconnects (and replays with `Last-Event-ID` or refreshes).
 * - `revalidate()` re-reads the session and its active organization (once), then re-runs every
 *   channel's `authorize` rule. A channel the subscriber may no longer read is dropped (`onRevoked`)
 *   and nothing more is delivered on it, not even messages already queued. A rule that throws is
 *   reported (`onError`) and leaves that one channel as it was until the next check. The transports call `tick()` on each heartbeat, which revalidates
 *   once `revalidateMs` has passed.
 */
import type { AuthSession } from '../auth'
import type { ActorOrganization } from '../models'
import type { RealtimeBroker } from './broker'
import {
  authorizeChannel,
  filterForSubscriber,
  type ChannelContext,
  type ChannelDefinition,
  type ChannelEvent,
  type ChannelVerdict,
  type RealtimeMessage,
} from './channels'

/** @internal Messages one connection may have waiting before it is closed. */
export const DEFAULT_MAX_QUEUE = 1000
/** @internal How often the session behind a connection is re-checked. */
export const DEFAULT_REVALIDATE_MS = 60_000

/** @internal A denied channel, as `onRevoked` receives it. */
export type RevokedChannel = Extract<ChannelVerdict, { ok: false }>

/** @internal What `new RealtimeConnection()` takes. */
export interface RealtimeConnectionOptions {
  /** The process broker. */
  broker: RealtimeBroker
  /** The request behind the connection (passed to `authorize` rules). */
  event: ChannelEvent
  /** Reads the subscriber's session again. If it throws, the current session is kept until the next check. */
  readSession: () => Promise<AuthSession | null>
  /** The session's active organization and the user's role there (`ctx.organization`). Default: none. */
  readOrganization?: (session: AuthSession | null) => Promise<ActorOrganization | null>
  /** The declared channels. */
  channels: () => readonly ChannelDefinition[]
  /** Sends one message, already filtered for this subscriber. */
  send: (message: RealtimeMessage) => Promise<void> | void
  /** A channel was dropped because the subscriber may no longer read it. */
  onRevoked: (channel: string, verdict: RevokedChannel) => void
  /** Too many messages are waiting: end the connection. Called once. */
  onOverflow: () => void
  /** The broker may have missed messages (a lost Postgres connection came back). */
  onResync?: () => void
  /** A channel filter, a session or organization re-read, or a channel's `authorize` rule during a re-check failed. */
  onError?: (error: unknown, context: string) => void
  /**
   * How many messages may wait to be sent before the subscriber counts as too slow and the
   * connection ends (`onOverflow`).
   * @default 1000
   */
  maxQueue?: number
  /**
   * How often, in milliseconds, the session and each channel's `authorize` rule are checked again.
   * @default 60000
   */
  revalidateMs?: number
  /** Clock (tests). */
  now?: () => number
}

interface ActiveSubscription {
  definition: ChannelDefinition
  ctx: ChannelContext
  unsubscribe: () => void
}

/**
 * @internal One subscriber's SSE or WebSocket connection: its subscriptions, an ordered and bounded
 * send queue, periodic session re-checks and resync notices. Both realtime transports use it.
 */
export class RealtimeConnection {
  private readonly subs = new Map<string, ActiveSubscription>()
  private tail: Promise<void> = Promise.resolve()
  private pending = 0
  private overflowed = false
  private closed = false
  private checking: Promise<void> | undefined
  private lastCheck: number
  private readonly offResync: () => void
  private readonly now: () => number

  constructor(
    /** The session the connection currently acts with (updated by `revalidate()`). */
    public session: AuthSession | null,
    private readonly options: RealtimeConnectionOptions,
  ) {
    this.now = options.now ?? Date.now
    this.lastCheck = this.now()
    this.offResync = options.broker.onResync(() => {
      if (!this.closed) options.onResync?.()
    })
  }

  /** Subscribed channel names. */
  get channels(): string[] {
    return [...this.subs.keys()]
  }

  /** Messages waiting to be filtered and sent. */
  get queued(): number {
    return this.pending
  }

  get isClosed(): boolean {
    return this.closed
  }

  has(channel: string): boolean {
    return this.subs.has(channel)
  }

  /** Decides whether the current session may subscribe to `channel`. */
  async authorize(channel: string): Promise<ChannelVerdict> {
    return this.authorizeWith(channel, await this.readOrganization())
  }

  /** The current session's active organization (`null` when signed out or none is read). */
  private async readOrganization(): Promise<ActorOrganization | null> {
    return this.session && this.options.readOrganization ? await this.options.readOrganization(this.session) : null
  }

  /** `rethrow`: a rule that throws is an error for the caller instead of a denial. */
  private authorizeWith(channel: string, organization: ActorOrganization | null, rethrow = false): Promise<ChannelVerdict> {
    return authorizeChannel(channel, this.session, this.options.event, this.options.channels(), organization, { rethrow })
  }

  /** Starts delivering `channel` (authorized by the caller) through the queue. */
  subscribe(channel: string, definition: ChannelDefinition, ctx: ChannelContext): void {
    if (this.closed || this.subs.has(channel)) return
    const unsubscribe = this.options.broker.subscribe(channel, (message) => {
      this.enqueue(async () => {
        // Looked up when the message's turn comes: a revoked channel delivers nothing more, and a
        // re-checked session applies to what is still waiting.
        const sub = this.subs.get(channel)
        if (!sub || this.closed) return
        const out = await this.filter(sub, message)
        if (out && !this.closed && this.subs.has(channel)) await this.options.send(out)
      })
    })
    this.subs.set(channel, { definition, ctx, unsubscribe })
  }

  /** Stops delivering `channel`. */
  unsubscribe(channel: string): boolean {
    const sub = this.subs.get(channel)
    if (!sub) return false
    sub.unsubscribe()
    this.subs.delete(channel)
    return true
  }

  /** The message as this subscriber may see it, or `null` (also when the filter fails). */
  async filter(sub: { definition: ChannelDefinition, ctx: ChannelContext }, message: RealtimeMessage): Promise<RealtimeMessage | null> {
    try {
      return await filterForSubscriber(sub.definition, message, sub.ctx)
    }
    catch (error) {
      this.options.onError?.(error, `filter on "${message.channel}"`)
      return null
    }
  }

  /** Filters `message` for its channel's subscription (replay). */
  prepare(message: RealtimeMessage): Promise<RealtimeMessage | null> {
    const sub = this.subs.get(message.channel)
    return sub ? this.filter(sub, message) : Promise.resolve(null)
  }

  /**
   * Runs `task` after everything queued so far. Returns `false` (and ends the connection through
   * `onOverflow`) when the queue is full.
   */
  enqueue(task: () => Promise<void>): boolean {
    if (this.closed || this.overflowed) return false
    if (this.pending >= (this.options.maxQueue ?? DEFAULT_MAX_QUEUE)) {
      this.overflow()
      return false
    }
    this.pending++
    this.tail = this.tail
      .then(task)
      .catch((error: unknown) => this.options.onError?.(error, 'delivery'))
      .finally(() => {
        this.pending--
      })
    return true
  }

  /** Ends the connection as too slow (`onOverflow`, once); the transport may call it, e.g. for a full socket buffer. */
  overflow(): void {
    if (this.closed || this.overflowed) return
    this.overflowed = true
    this.options.onOverflow()
  }

  /** Call on every heartbeat: re-checks the session once `revalidateMs` has passed. */
  tick(): Promise<void> {
    if (this.closed || this.now() - this.lastCheck < (this.options.revalidateMs ?? DEFAULT_REVALIDATE_MS)) return Promise.resolve()
    return this.revalidate()
  }

  /**
   * Re-reads the session and re-runs every subscribed channel's `authorize` rule; drops (and
   * reports through `onRevoked`) the channels it no longer allows.
   */
  revalidate(): Promise<void> {
    this.checking ??= this.check().finally(() => {
      this.checking = undefined
    })
    return this.checking
  }

  private async check(): Promise<void> {
    this.lastCheck = this.now()
    let session: AuthSession | null
    try {
      session = await this.options.readSession()
    }
    catch (error) {
      // The auth store is unreachable: keep the current session and try again next time.
      this.options.onError?.(error, 'session re-check')
      return
    }
    if (this.closed) return
    // The organization is the same for every channel: read once per check, not once per channel.
    let organization: ActorOrganization | null
    try {
      organization = session && this.options.readOrganization ? await this.options.readOrganization(session) : null
    }
    catch (error) {
      // Like an unreachable auth store: nothing changes until the next check.
      this.options.onError?.(error, 'organization re-check')
      return
    }
    if (this.closed) return
    this.session = session
    for (const [channel, sub] of [...this.subs]) {
      let verdict: ChannelVerdict
      try {
        verdict = await this.authorizeWith(channel, organization, true)
      }
      catch (error) {
        // The rule could not be evaluated: this channel keeps its previous verdict until the next
        // check, and the others are still checked.
        this.options.onError?.(error, `authorize on "${channel}"`)
        if (this.closed) return
        continue
      }
      if (this.closed) return
      if (this.subs.get(channel) !== sub) continue
      if (verdict.ok) {
        sub.ctx = verdict.ctx
        continue
      }
      this.unsubscribe(channel)
      this.options.onRevoked(channel, verdict)
    }
  }

  /** Unsubscribes everything; queued messages are dropped. */
  close(): void {
    if (this.closed) return
    this.closed = true
    this.offResync()
    for (const sub of this.subs.values()) sub.unsubscribe()
    this.subs.clear()
  }
}
