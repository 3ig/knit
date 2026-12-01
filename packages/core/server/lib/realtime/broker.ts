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
import type { RealtimeMessage } from './channels'
import type { KnitChannelInput } from '../../../shared/knit-types'
import { isValidChannelName } from '../../../shared/realtime'

export type RealtimeBackendName = 'memory' | 'postgres'

export interface RealtimeBackend {
  readonly name: RealtimeBackendName
  /** Sends a message to every process (including this one, through `deliver`). */
  publish(message: RealtimeMessage, encoded: string): Promise<void>
  /** Starts receiving; called once, on the first local subscription. */
  start(deliver: (message: RealtimeMessage) => void): Promise<void>
  close(): Promise<void>
}

export type RealtimeListener = (message: RealtimeMessage) => void

export interface RealtimeSettings {
  backend: RealtimeBackendName
  /** Postgres URL for the `postgres` backend. */
  url?: string | undefined
  /** Messages kept for `Last-Event-ID` replay. */
  history: number
  /** Largest serialized message, in bytes. */
  maxPayload: number
  /** Seconds between heartbeats on open connections. */
  heartbeat: number
  /** Channels one connection may subscribe to. */
  maxChannels: number
}

export const DEFAULT_REALTIME_SETTINGS: RealtimeSettings = {
  backend: 'memory',
  history: 200,
  maxPayload: 64 * 1024,
  heartbeat: 25,
  maxChannels: 20,
}

export class RealtimeError extends Error {
  constructor(message: string) {
    super(`[knit:realtime] ${message}`)
    this.name = 'RealtimeError'
  }
}

export function parseRealtimeBackend(value: unknown): RealtimeBackendName {
  const raw = typeof value === 'string' ? value.trim().toLowerCase() : ''
  if (raw === '' || raw === 'memory') return 'memory'
  if (raw === 'postgres' || raw === 'postgresql' || raw === 'pg') return 'postgres'
  throw new RealtimeError(`Unknown realtime backend "${String(value)}" (use "memory" or "postgres").`)
}

function positive(value: unknown, fallback: number): number {
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback
}

/** Normalises settings from runtimeConfig or env strings. */
export function resolveRealtimeSettings(input: {
  backend?: unknown
  url?: string | undefined
  history?: unknown
  maxPayload?: unknown
  heartbeat?: unknown
  maxChannels?: unknown
}): RealtimeSettings {
  const d = DEFAULT_REALTIME_SETTINGS
  return {
    backend: parseRealtimeBackend(input.backend),
    url: input.url || undefined,
    history: input.history === 0 || input.history === '0' ? 0 : positive(input.history, d.history),
    maxPayload: positive(input.maxPayload, d.maxPayload),
    heartbeat: positive(input.heartbeat, d.heartbeat),
    maxChannels: positive(input.maxChannels, d.maxChannels),
  }
}

/** Settings from `NUXT_KNIT_REALTIME_*` and `DATABASE_URL` (processes without Nitro). */
export function realtimeSettingsFromEnv(env: Record<string, string | undefined> = process.env): RealtimeSettings {
  return resolveRealtimeSettings({
    backend: env['NUXT_KNIT_REALTIME_BACKEND'],
    url: env['DATABASE_URL'],
    history: env['NUXT_KNIT_REALTIME_HISTORY'],
    maxPayload: env['NUXT_KNIT_REALTIME_MAX_PAYLOAD'],
    heartbeat: env['NUXT_KNIT_REALTIME_HEARTBEAT'],
    maxChannels: env['NUXT_KNIT_REALTIME_MAX_CHANNELS'],
  })
}

const PROCESS_TAG = Math.random().toString(36).slice(2, 6).padEnd(4, '0')
let sequence = 0

/** Unique, time-ordered within a process: `<ms base36>-<seq base36>-<process tag>`. */
export function nextMessageId(now = Date.now()): string {
  sequence = (sequence + 1) % 1_679_616 // 36^4
  return `${now.toString(36)}-${sequence.toString(36).padStart(4, '0')}-${PROCESS_TAG}`
}

/** In-process backend: delivery is a function call. */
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

export class RealtimeBroker {
  private readonly listeners = new Map<string, Set<RealtimeListener>>()
  private readonly history: RealtimeMessage[] = []
  private started: Promise<void> | undefined
  private closed = false

  constructor(
    readonly backend: RealtimeBackend,
    readonly settings: RealtimeSettings,
  ) {}

  /** Starts the backend's receiving side (idempotent). */
  start(): Promise<void> {
    this.started ??= this.backend.start(message => this.deliver(message)).catch((error: unknown) => {
      this.started = undefined
      throw error
    })
    return this.started
  }

  /**
   * Publishes `event` with `data` (anything JSON-serializable; it is sent as JSON, so subscribers
   * see dates as ISO strings) to everyone subscribed to `channel`.
   */
  async publish<T>(channel: string, event: string, data: T): Promise<RealtimeMessage> {
    if (this.closed) throw new RealtimeError('The broker is closed.')
    if (!isValidChannelName(channel)) throw new RealtimeError(`Invalid channel name "${channel}".`)
    if (!event || event.length > 100) throw new RealtimeError('Event names must be 1–100 characters.')
    const json = JSON.stringify(data ?? null)
    const message: RealtimeMessage = { channel, event, data: JSON.parse(json) as unknown, id: nextMessageId() }
    const encoded = JSON.stringify(message)
    const size = Buffer.byteLength(encoded)
    if (size > this.settings.maxPayload) {
      throw new RealtimeError(`Message on "${channel}" is ${size} bytes, over the ${this.settings.maxPayload}-byte limit (NUXT_KNIT_REALTIME_MAX_PAYLOAD). Publish ids and let clients fetch the rest.`)
    }
    // The memory backend only needs the receiving side when someone listens; for postgres the
    // publisher does not have to listen at all (a worker process only sends).
    if (this.backend.name === 'memory') await this.start()
    await this.backend.publish(message, encoded)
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
   * Messages after `lastId` on the given channels, from this process's recent history
   * (`Last-Event-ID` replay). `null` when `lastId` is no longer (or never was) in the history.
   */
  since(lastId: string, channels: ReadonlySet<string>): RealtimeMessage[] | null {
    const index = this.history.findIndex(m => m.id === lastId)
    if (index === -1) return null
    return this.history.slice(index + 1).filter(m => channels.has(m.channel))
  }

  private deliver(message: RealtimeMessage): void {
    if (this.settings.history > 0) {
      this.history.push(message)
      if (this.history.length > this.settings.history) this.history.splice(0, this.history.length - this.settings.history)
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
    throw new RealtimeError('The postgres realtime backend needs DATABASE_URL (a postgres:// URL). PGlite is single-process: use the memory backend with it.')
  }
  // Loaded lazily so that layer schema files importing this module do not pull in `pg`.
  const { PostgresBackend } = await import('./postgres')
  return new PostgresBackend({ url: settings.url })
}

/** Replaces the process broker (closing the previous one). */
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

/** Closes and forgets the process broker (server shutdown, tests). */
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
 */
export async function publish<T, const C extends string = string>(channel: KnitChannelInput<C>, event: string, data: T): Promise<RealtimeMessage> {
  return (await getBroker()).publish(channel, event, data)
}
