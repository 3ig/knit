/**
 * The realtime broker. Framework-agnostic: Nitro, `manage`
 * commands and tasks all publish through it.
 *
 *   await publish('comments:post:3', 'created', { id: 7 })
 *
 * Backends:
 * - `memory` (default): in-process. Only subscribers of the same process receive events.
 * - `postgres`: `LISTEN/NOTIFY` on `DATABASE_URL`, so several app instances and a separate
 *   `manage worker` share events (see `postgres.ts`).
 *
 * The broker is a process-wide singleton on `globalThis`. Without `configureRealtime()` it
 * configures itself from the environment on first use (`NUXT_KNIT_REALTIME_*`, `DATABASE_URL`),
 * which is how a `manage worker` process publishes.
 */
import { getLogger } from '../logger'
import type { RealtimeMessage, RealtimeModelMarker } from './channels'
import type { KnitChannelInput } from '../../../shared/knit-types'
import { isValidChannelName } from '../../../shared/realtime'
import { KnitError, type KnitErrorCode } from '../../../shared/errors'
import { withSpan } from '../telemetry'

/** The realtime backends: `memory` (one process) or `postgres` (`LISTEN/NOTIFY`, every process). */
export type RealtimeBackendName = 'memory' | 'postgres'

/** How a broker moves messages between processes. Knit ships the `memory` and `postgres` backends. */
export interface RealtimeBackend {
  /** Which backend this is. */
  readonly name: RealtimeBackendName
  /** Sends a message to every process (including this one, through `deliver`). */
  publish(message: RealtimeMessage, encoded: string): Promise<void>
  /**
   * Starts receiving; called once, on the first local subscription. A backend that can lose
   * messages (a dropped connection) calls `resync` once it receives again, so subscribers refresh.
   */
  start(deliver: (message: RealtimeMessage) => void, resync?: () => void): Promise<void>
  /** Stops receiving and releases connections. */
  close(): Promise<void>
}

/** A local subscriber, as passed to `RealtimeBroker.subscribe()`. */
export type RealtimeListener = (message: RealtimeMessage) => void

/** Broker settings (`NUXT_KNIT_REALTIME_*`), as `configureRealtime()` takes them. */
export interface RealtimeSettings {
  /**
   * `memory` or `postgres`.
   * @default 'memory'
   */
  backend: RealtimeBackendName
  /** Postgres URL for the `postgres` backend (publishing; a pooled URL is fine). */
  url?: string | undefined
  /** URL for the LISTEN connection, which needs a session of its own (`DATABASE_DIRECT_URL`); default `url`. */
  listenUrl?: string | undefined
  /**
   * Messages kept for `Last-Event-ID` replay.
   * @default 200
   */
  history: number
  /**
   * Largest serialized message, in bytes.
   * @default 65536
   */
  maxPayload: number
  /**
   * Seconds between heartbeats on open connections.
   * @default 25
   */
  heartbeat: number
  /**
   * Channels one connection may subscribe to.
   * @default 20
   */
  maxChannels: number
}

/** @internal The settings used for anything `configureRealtime()` is not given. */
export const DEFAULT_REALTIME_SETTINGS: RealtimeSettings = {
  backend: 'memory',
  history: 200,
  maxPayload: 64 * 1024,
  heartbeat: 25,
  maxChannels: 20,
}

/** Thrown by the broker: invalid channel or event names, oversized messages, a closed broker, bad settings. */
export class RealtimeError extends KnitError {
  constructor(code: KnitErrorCode, message: string) {
    super(code, `[knit:realtime] ${message}`)
    this.name = 'RealtimeError'
  }
}

/**
 * Reads a backend name (`memory`, `postgres`, `postgresql`, `pg`); empty means `memory`.
 * Throws `RealtimeError` for anything else.
 * @internal
 */
export function parseRealtimeBackend(value: unknown): RealtimeBackendName {
  const raw = typeof value === 'string' ? value.trim().toLowerCase() : ''
  if (raw === '' || raw === 'memory') return 'memory'
  if (raw === 'postgres' || raw === 'postgresql' || raw === 'pg') return 'postgres'
  throw new RealtimeError('KNIT_E1001', `Unknown realtime backend "${String(value)}" (use "memory" or "postgres").`)
}

function positive(value: unknown, fallback: number): number {
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback
}

/**
 * Normalises settings from runtimeConfig or env strings.
 * @internal
 */
export function resolveRealtimeSettings(input: {
  backend?: unknown
  url?: string | undefined
  listenUrl?: string | undefined
  history?: unknown
  maxPayload?: unknown
  heartbeat?: unknown
  maxChannels?: unknown
}): RealtimeSettings {
  const d = DEFAULT_REALTIME_SETTINGS
  return {
    backend: parseRealtimeBackend(input.backend),
    url: input.url || undefined,
    listenUrl: input.listenUrl || undefined,
    history: input.history === 0 || input.history === '0' ? 0 : positive(input.history, d.history),
    maxPayload: positive(input.maxPayload, d.maxPayload),
    heartbeat: positive(input.heartbeat, d.heartbeat),
    maxChannels: positive(input.maxChannels, d.maxChannels),
  }
}

/**
 * Settings from `NUXT_KNIT_REALTIME_*` and `DATABASE_URL` (processes without Nitro).
 * @internal
 */
export function realtimeSettingsFromEnv(env: Record<string, string | undefined> = process.env): RealtimeSettings {
  return resolveRealtimeSettings({
    backend: env['NUXT_KNIT_REALTIME_BACKEND'],
    url: env['DATABASE_URL'],
    listenUrl: env['DATABASE_DIRECT_URL'],
    history: env['NUXT_KNIT_REALTIME_HISTORY'],
    maxPayload: env['NUXT_KNIT_REALTIME_MAX_PAYLOAD'],
    heartbeat: env['NUXT_KNIT_REALTIME_HEARTBEAT'],
    maxChannels: env['NUXT_KNIT_REALTIME_MAX_CHANNELS'],
  })
}

const PROCESS_TAG = Math.random().toString(36).slice(2, 6).padEnd(4, '0')
let sequence = 0

/**
 * Unique, time-ordered within a process: `<ms base36>-<seq base36>-<process tag>`.
 * @internal
 */
export function nextMessageId(now = Date.now()): string {
  sequence = (sequence + 1) % 1_679_616 // 36^4
  return `${now.toString(36)}-${sequence.toString(36).padStart(4, '0')}-${PROCESS_TAG}`
}

/**
 * In-process backend: delivery is a function call.
 * @internal
 */
export class MemoryBackend implements RealtimeBackend {
  readonly name = 'memory'
  private deliver: ((message: RealtimeMessage) => void) | undefined

  async publish(message: RealtimeMessage): Promise<void> {
    this.deliver?.(message)
  }

  async start(deliver: (message: RealtimeMessage) => void): Promise<void> {
    this.deliver = deliver
  }

  async close(): Promise<void> {
    this.deliver = undefined
  }
}

/**
 * Publishes messages through a backend and delivers them to this process's subscribers, keeping a
 * short history for replay. There is one per process: get it with `getBroker()`.
 */
export class RealtimeBroker {
  private readonly listeners = new Map<string, Set<RealtimeListener>>()
  private readonly resyncListeners = new Set<() => void>()
  private readonly history: RealtimeMessage[] = []
  private started: Promise<void> | undefined
  private closed = false

  constructor(
    readonly backend: RealtimeBackend,
    readonly settings: RealtimeSettings,
  ) {}

  /** Starts the backend's receiving side (idempotent). */
  start(): Promise<void> {
    this.started ??= this.backend.start(message => this.deliver(message), () => this.resync()).catch((error: unknown) => {
      this.started = undefined
      throw error
    })
    return this.started
  }

  /**
   * Publishes `event` with `data` (anything JSON-serializable; it is sent as JSON, so subscribers
   * see dates as ISO strings) to everyone subscribed to `channel`.
   */
  async publish<T>(channel: string, event: string, data: T, local?: object, model?: RealtimeModelMarker): Promise<RealtimeMessage> {
    if (this.closed) throw new RealtimeError('KNIT_E1604', 'The broker is closed.')
    if (!isValidChannelName(channel)) throw new RealtimeError('KNIT_E1602', `Invalid channel name "${channel}".`)
    if (!event || event.length > 100) throw new RealtimeError('KNIT_E1602', 'Event names must be 1–100 characters.')
    const json = JSON.stringify(data ?? null)
    const message: RealtimeMessage = { channel, event, data: JSON.parse(json) as unknown, id: nextMessageId(), ...(model ? { model: JSON.parse(JSON.stringify(model)) as RealtimeModelMarker } : {}) }
    const encoded = JSON.stringify(message)
    const size = Buffer.byteLength(encoded)
    if (size > this.settings.maxPayload) {
      throw new RealtimeError('KNIT_E1603', `Message on "${channel}" is ${size} bytes, over the ${this.settings.maxPayload}-byte limit (NUXT_KNIT_REALTIME_MAX_PAYLOAD). Publish ids and let clients fetch the rest.`)
    }
    // The memory backend only needs the receiving side when someone listens; for postgres the
    // publisher does not have to listen at all (a worker process only sends).
    if (this.backend.name === 'memory') await this.start()
    // The context only saves database queries at delivery time (without it, a model message is
    // checked against the database), so it is kept only when something here can use it: a local
    // listener now, or the replay history.
    if (local && (this.settings.history > 0 || this.listeners.has(channel))) rememberLocal(message.id, local)
    await withSpan(`realtime.publish ${channel}`, { 'knit.realtime.channel': channel, 'knit.realtime.event': event, 'knit.realtime.bytes': size, 'knit.realtime.backend': this.backend.name }, () => this.backend.publish(message, encoded), { kind: 'producer' })
    return message
  }

  /** Subscribes to one exact channel name. Returns the unsubscribe function. */
  subscribe(channel: string, listener: RealtimeListener): () => void {
    let set = this.listeners.get(channel)
    if (!set) {
      set = new Set()
      this.listeners.set(channel, set)
    }
    set.add(listener)
    this.start().catch((error: unknown) => {
      getLogger('realtime').withError(error).error('Could not start the realtime backend')
    })
    return () => {
      const current = this.listeners.get(channel)
      if (!current) return
      current.delete(listener)
      if (!current.size) this.listeners.delete(channel)
    }
  }

  /** Number of local listeners (tests, health). */
  get listenerCount(): number {
    let n = 0
    for (const set of this.listeners.values()) n += set.size
    return n
  }

  /**
   * Local subscriptions per channel name (the Knit DevTools tab). Read from the listener sets, so
   * subscribing costs nothing extra.
   * @internal
   */
  subscriberCounts(): Map<string, number> {
    return new Map([...this.listeners].map(([channel, set]) => [channel, set.size]))
  }

  /**
   * Messages after `lastId` on the given channels, from this process's recent history
   * (`Last-Event-ID` replay). `null` when `lastId` is no longer (or never was) in the history.
   */
  since(lastId: string, channels: ReadonlySet<string>): RealtimeMessage[] | null {
    const index = this.history.findIndex(m => m.id === lastId)
    if (index === -1) return null
    return this.history.slice(index + 1).filter(m => channels.has(m.channel))
  }

  /**
   * Calls `listener` when the backend may have dropped messages (a lost Postgres LISTEN connection
   * came back). Returns the function that removes it.
   */
  onResync(listener: () => void): () => void {
    this.resyncListeners.add(listener)
    return () => this.resyncListeners.delete(listener)
  }

  /** Messages may have been missed: the history has a gap, so it can't replay any more. */
  private resync(): void {
    forgetLocal(this.history.splice(0))
    for (const listener of [...this.resyncListeners]) {
      try {
        listener()
      }
      catch (error) {
        getLogger('realtime').withError(error).error('A realtime resync listener failed')
      }
    }
  }

  private deliver(message: RealtimeMessage): void {
    if (this.settings.history > 0) {
      this.history.push(message)
      // The context of a message published here now lives exactly as long as its history entry.
      keepLocal(message.id)
      if (this.history.length > this.settings.history) forgetLocal(this.history.splice(0, this.history.length - this.settings.history))
    }
    const set = this.listeners.get(message.channel)
    if (!set) return
    for (const listener of [...set]) {
      try {
        listener(message)
      }
      catch (error) {
        getLogger('realtime').withError(error).error(`A listener on "${message.channel}" failed`)
      }
    }
  }

  async close(): Promise<void> {
    if (this.closed) return
    this.closed = true
    this.listeners.clear()
    this.resyncListeners.clear()
    forgetLocal(this.history.splice(0))
    await this.backend.close()
  }
}

const BROKER_KEY = Symbol.for('knit.realtime.broker')

interface BrokerStore {
  broker?: RealtimeBroker | undefined
  pending?: Promise<RealtimeBroker> | undefined
}

function store(): BrokerStore {
  const g = globalThis as typeof globalThis & { [BROKER_KEY]?: BrokerStore }
  return (g[BROKER_KEY] ??= {})
}

async function createBackend(settings: RealtimeSettings): Promise<RealtimeBackend> {
  if (settings.backend === 'memory') return new MemoryBackend()
  if (!settings.url) {
    throw new RealtimeError('KNIT_E1002', 'The postgres realtime backend needs DATABASE_URL (a postgres:// URL). PGlite is single-process: use the memory backend with it.')
  }
  // Loaded lazily so that layer schema files importing this module do not pull in `pg`.
  const { PostgresBackend } = await import('./postgres')
  return new PostgresBackend({ url: settings.url, ...(settings.listenUrl ? { listenUrl: settings.listenUrl } : {}) })
}

/**
 * @internal
 * Replaces the process broker (closing the previous one). The server calls it at startup from
 * `runtimeConfig`; other processes get a broker configured from the environment on first use, so
 * call it yourself only to use different settings, e.g. in a test.
 * @example
 * await configureRealtime({ backend: 'memory', history: 0 })
 */
export async function configureRealtime(settings: Partial<RealtimeSettings> = {}): Promise<RealtimeBroker> {
  const resolved: RealtimeSettings = { ...DEFAULT_REALTIME_SETTINGS, ...settings }
  const s = store()
  const previous = s.broker ?? (s.pending ? await s.pending.catch(() => undefined) : undefined)
  const pending = createBackend(resolved).then(backend => new RealtimeBroker(backend, resolved))
  s.pending = pending
  s.broker = undefined
  try {
    const broker = await pending
    if (s.pending === pending) s.broker = broker
    return broker
  }
  finally {
    if (s.pending === pending) s.pending = undefined
    if (previous) await previous.close()
  }
}

/** The process broker, configured from the environment if nothing configured it yet. */
export async function getBroker(): Promise<RealtimeBroker> {
  const s = store()
  if (s.broker) return s.broker
  if (s.pending) return s.pending
  return configureRealtime(realtimeSettingsFromEnv())
}

/** @internal Closes and forgets the process broker (server shutdown, tests). */
export async function closeRealtime(): Promise<void> {
  const s = store()
  const broker = s.broker ?? (s.pending ? await s.pending.catch(() => undefined) : undefined)
  s.broker = undefined
  s.pending = undefined
  await broker?.close()
}

/**
 * Publishes an event to a channel from any server code: routes, signal receivers, tasks,
 * `manage` commands. Resolves with the delivered message.
 *
 * Inside a project a literal channel name has to match a declared channel (`Knit.Channels`); a
 * non-literal `string` is not checked at compile time.
 *
 * @signature function publish<T>(channel: KnitChannelInput, event: string, data: T): Promise<RealtimeMessage>
 * @example
 * await publish('site:announcements', 'posted', { title: 'Maintenance at 22:00' })
 *
 * // Send ids and small display fields; clients fetch the rest through the API
 * await publish(`comments:post:${post.id}`, 'created', { id: comment.id })
 */
export async function publish<T, const C extends string = string>(channel: KnitChannelInput<C>, event: string, data: T): Promise<RealtimeMessage> {
  return (await getBroker()).publish(channel, event, data)
}

// Server-side context for a message published in this process (the row behind a model broadcast),
// looked up by message id when it is delivered here. Never sent anywhere. It lives as long as the
// message is in the replay history; a message that is not (history off, or its NOTIFY never came
// back) drops it after a minute. Losing it is safe: delivery then checks the database instead.
const LOCAL_KEY = Symbol.for('knit.realtime.local')
interface LocalEntry {
  local: object
  timer: ReturnType<typeof setTimeout> | undefined
}
function localStore(): Map<string, LocalEntry> {
  const g = globalThis as typeof globalThis & { [LOCAL_KEY]?: Map<string, LocalEntry> }
  return (g[LOCAL_KEY] ??= new Map())
}

/** How long the context of a message that is not in the history is kept. */
const LOCAL_TTL_MS = 60_000

function rememberLocal(id: string, local: object): void {
  const store = localStore()
  const timer = setTimeout(() => store.delete(id), LOCAL_TTL_MS)
  timer.unref?.()
  store.set(id, { local, timer })
}

/** The message entered the history: keep its context until it leaves it. */
function keepLocal(id: string): void {
  const entry = localStore().get(id)
  if (entry?.timer) {
    clearTimeout(entry.timer)
    entry.timer = undefined
  }
}

/** The messages left the history: drop their context. */
function forgetLocal(messages: readonly RealtimeMessage[]): void {
  const store = localStore()
  for (const message of messages) {
    const entry = store.get(message.id)
    if (!entry) continue
    if (entry.timer) clearTimeout(entry.timer)
    store.delete(message.id)
  }
}

/**
 * The server-side context published with message `id` in this process, if any.
 * @internal
 */
export function localMessageContext(id: string): object | undefined {
  return localStore().get(id)?.local
}

/**
 * `publish()` with server-side context kept in this process for delivery-time checks (`broadcastModel`
 * keeps the row, so each subscriber only gets rows the model's policy lets them see).
 * @internal
 */
export async function publishWithContext<T>(channel: string, event: string, data: T, local: object | undefined, model?: RealtimeModelMarker): Promise<RealtimeMessage> {
  return (await getBroker()).publish(channel, event, data, local, model)
}
