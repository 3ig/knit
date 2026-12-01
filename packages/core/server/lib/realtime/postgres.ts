/**
 * Postgres backend: `NOTIFY knit_realtime, '<payload>'` to publish, one dedicated `LISTEN`
 * connection per process to receive. Every app instance and `manage worker` connected to the same
 * database sees every event.
 *
 * NOTIFY payloads must be shorter than 8000 bytes. Messages that do not fit are split into
 * base64 chunks and reassembled by the listeners (incomplete sets are dropped after 30 s). The
 * broker's `maxPayload` (64 KiB by default) caps the total size.
 *
 * Postgres delivers notifications only when the sending transaction commits, and only to
 * connections listening at that moment: a listener that is reconnecting misses what was sent
 * meanwhile. Notifications are not persisted, so after a reconnect the backend calls `resync` and
 * the broker tells subscribers to refresh.
 *
 * The LISTEN connection uses TCP keepalive and is probed with `SELECT 1` every 30 s; a probe that
 * fails or takes longer than 10 s counts as a lost connection. A failed first connection is retried
 * with the same backoff as a lost one.
 */
import type pg from 'pg'
import { parseEnvelope } from '../../../shared/realtime'
import { getLogger } from '../logger'
import type { RealtimeBackend } from './broker'
import { parseModelMarker, type RealtimeMessage } from './channels'

/** The Postgres notification channel all Knit realtime traffic goes through. */
export const NOTIFY_CHANNEL = 'knit_realtime'
/** Postgres rejects payloads of 8000 bytes or more. */
export const NOTIFY_LIMIT = 8000
/** Base64 characters per chunk (leaves room for the chunk envelope). */
export const CHUNK_SIZE = 7000
const CHUNK_TTL_MS = 30_000
/** How often the LISTEN connection is probed, and how long a probe may take. */
const PROBE_INTERVAL_MS = 30_000
const PROBE_TIMEOUT_MS = 10_000

/** An envelope plus the server-side `model` marker, when it carries one. */
function parseMessage(value: unknown): RealtimeMessage | null {
  const envelope = parseEnvelope(value)
  if (!envelope) return null
  const model = parseModelMarker((value as Record<string, unknown>)['model'])
  return model ? { ...envelope, model } : envelope
}

interface ChunkFrame {
  /** Message id. */
  c: string
  /** Chunk index. */
  i: number
  /** Chunk count. */
  n: number
  /** Base64 slice of the UTF-8 message JSON. */
  d: string
}

/** Splits an encoded message into NOTIFY payloads (one payload when it fits). */
export function encodeNotifications(message: RealtimeMessage, encoded = JSON.stringify(message)): string[] {
  if (Buffer.byteLength(encoded) < NOTIFY_LIMIT) return [encoded]
  const base64 = Buffer.from(encoded, 'utf8').toString('base64')
  const total = Math.ceil(base64.length / CHUNK_SIZE)
  const payloads: string[] = []
  for (let i = 0; i < total; i++) {
    const frame: ChunkFrame = { c: message.id, i, n: total, d: base64.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE) }
    payloads.push(JSON.stringify({ chunk: frame }))
  }
  return payloads
}

function parseChunk(value: unknown): ChunkFrame | null {
  if (typeof value !== 'object' || value === null || !('chunk' in value)) return null
  const chunk = (value as { chunk: unknown }).chunk
  if (typeof chunk !== 'object' || chunk === null) return null
  const { c, i, n, d } = chunk as Record<string, unknown>
  if (typeof c !== 'string' || typeof d !== 'string' || !Number.isInteger(i) || !Number.isInteger(n)) return null
  const index = i as number
  const count = n as number
  if (count < 1 || count > 10_000 || index < 0 || index >= count) return null
  return { c, i: index, n: count, d }
}

/** Reassembles NOTIFY payloads into messages. */
export class NotificationDecoder {
  private readonly partial = new Map<string, { parts: (string | undefined)[], received: number, at: number }>()

  /** The complete message this payload finishes, or `null`. Malformed payloads are ignored. */
  push(payload: string, now = Date.now()): RealtimeMessage | null {
    this.prune(now)
    let parsed: unknown
    try {
      parsed = JSON.parse(payload)
    }
    catch {
      return null
    }
    const chunk = parseChunk(parsed)
    if (!chunk) return parseMessage(parsed)
    let entry = this.partial.get(chunk.c)
    if (!entry) {
      entry = { parts: Array.from({ length: chunk.n }), received: 0, at: now }
      this.partial.set(chunk.c, entry)
    }
    if (entry.parts.length !== chunk.n || entry.parts[chunk.i] !== undefined) return null
    entry.parts[chunk.i] = chunk.d
    entry.received++
    if (entry.received < chunk.n) return null
    this.partial.delete(chunk.c)
    try {
      return parseMessage(JSON.parse(Buffer.from(entry.parts.join(''), 'base64').toString('utf8')))
    }
    catch {
      return null
    }
  }

  /** Drops incomplete messages older than 30 s. */
  prune(now = Date.now()): void {
    for (const [id, entry] of this.partial) {
      if (now - entry.at > CHUNK_TTL_MS) this.partial.delete(id)
    }
  }

  get pending(): number {
    return this.partial.size
  }
}

export interface PostgresBackendOptions {
  /** For publishing (`pg_notify` works through a transaction pooler). */
  url: string
  /** For the LISTEN connection, which must be a session of its own; default `url`. */
  listenUrl?: string
}

export class PostgresBackend implements RealtimeBackend {
  readonly name = 'postgres'
  private pool: pg.Pool | undefined
  private listener: pg.Client | undefined
  private deliver: ((message: RealtimeMessage) => void) | undefined
  private resync: (() => void) | undefined
  private readonly decoder = new NotificationDecoder()
  private closed = false
  private connecting = false
  private retryTimer: ReturnType<typeof setTimeout> | undefined
  private probeTimer: ReturnType<typeof setInterval> | undefined
  private attempts = 0

  constructor(private readonly options: PostgresBackendOptions) {}

  private async pg(): Promise<typeof pg> {
    return (await import('pg')).default
  }

  private async getPool(): Promise<pg.Pool> {
    if (!this.pool) {
      const { Pool } = await this.pg()
      // allowExitOnIdle: a `manage` process that only publishes can still exit.
      this.pool = new Pool({ connectionString: this.options.url, max: 2, idleTimeoutMillis: 10_000, allowExitOnIdle: true })
      this.pool.on('error', (error) => {
        getLogger('realtime').withError(error).warn('Idle realtime publish connection failed')
      })
    }
    return this.pool
  }

  async publish(message: RealtimeMessage, encoded: string): Promise<void> {
    if (this.closed) return
    const pool = await this.getPool()
    for (const payload of encodeNotifications(message, encoded)) {
      await pool.query('SELECT pg_notify($1, $2)', [NOTIFY_CHANNEL, payload])
    }
  }

  /**
   * Connects the LISTEN session. A failure is logged and retried with backoff (it does not throw),
   * so receiving starts as soon as the database is reachable.
   */
  async start(deliver: (message: RealtimeMessage) => void, resync?: () => void): Promise<void> {
    this.deliver = deliver
    this.resync = resync
    try {
      await this.connect()
    }
    catch (error) {
      getLogger('realtime').withError(error).warn('Realtime LISTEN connection failed; retrying')
      this.scheduleReconnect()
    }
  }

  private async connect(): Promise<void> {
    if (this.closed || this.connecting || this.listener) return
    this.connecting = true
    try {
      await this.open()
    }
    finally {
      this.connecting = false
    }
  }

  private async open(): Promise<void> {
    const { Client } = await this.pg()
    // LISTEN belongs to one server session: behind a transaction pooler, use the direct URL.
    // keepAlive: a peer that vanished without closing the socket is noticed by the OS.
    const client = new Client({
      connectionString: this.options.listenUrl ?? this.options.url,
      application_name: 'knit-realtime',
      keepAlive: true,
      keepAliveInitialDelayMillis: 10_000,
    })
    client.on('notification', (notification) => {
      if (notification.channel !== NOTIFY_CHANNEL || !notification.payload) return
      const message = this.decoder.push(notification.payload)
      if (message) this.deliver?.(message)
    })
    const lost = (error?: Error): void => {
      if (this.listener !== client) return
      this.listener = undefined
      this.stopProbe()
      client.removeAllListeners('notification')
      client.end().catch(() => undefined)
      if (this.closed) return
      const log = getLogger('realtime')
      if (error) log.withError(error).warn('Realtime LISTEN connection lost; reconnecting')
      else log.warn('Realtime LISTEN connection closed; reconnecting')
      this.scheduleReconnect()
    }
    client.on('error', error => lost(error))
    client.on('end', () => lost())
    try {
      await client.connect()
      await client.query(`LISTEN ${NOTIFY_CHANNEL}`)
    }
    catch (error) {
      client.removeAllListeners('notification')
      client.end().catch(() => undefined)
      throw error
    }
    if (this.closed) {
      await client.end().catch(() => undefined)
      return
    }
    this.listener = client
    this.startProbe(client, lost)
    const missed = this.attempts > 0
    this.attempts = 0
    if (missed) {
      getLogger('realtime').info('Realtime LISTEN connection restored')
      // Notifications sent while disconnected are gone: subscribers must refresh.
      this.resync?.()
    }
  }

  /** Probes the connection; a failed or hanging probe drops it, which reconnects. */
  private startProbe(client: pg.Client, lost: (error?: Error) => void): void {
    this.stopProbe()
    let probing = false
    this.probeTimer = setInterval(() => {
      if (probing || this.listener !== client) return
      probing = true
      let timeout: ReturnType<typeof setTimeout> | undefined
      const deadline = new Promise<never>((_, reject) => {
        timeout = setTimeout(() => reject(new Error(`No answer to the realtime LISTEN probe within ${PROBE_TIMEOUT_MS / 1000} s`)), PROBE_TIMEOUT_MS)
      })
      Promise.race([client.query('SELECT 1'), deadline])
        .catch((error: unknown) => lost(error instanceof Error ? error : new Error(String(error))))
        .finally(() => {
          clearTimeout(timeout)
          probing = false
        })
    }, PROBE_INTERVAL_MS)
    this.probeTimer.unref?.()
  }

  private stopProbe(): void {
    if (this.probeTimer) clearInterval(this.probeTimer)
    this.probeTimer = undefined
  }

  private scheduleReconnect(): void {
    if (this.closed || this.retryTimer) return
    this.attempts++
    const delay = Math.min(30_000, 500 * 2 ** Math.min(this.attempts, 6))
    this.retryTimer = setTimeout(() => {
      this.retryTimer = undefined
      this.connect().catch((error: unknown) => {
        getLogger('realtime').withError(error).warn('Realtime LISTEN reconnect failed')
        this.scheduleReconnect()
      })
    }, delay)
    this.retryTimer.unref?.()
  }

  async close(): Promise<void> {
    this.closed = true
    if (this.retryTimer) clearTimeout(this.retryTimer)
    this.retryTimer = undefined
    this.stopProbe()
    const listener = this.listener
    this.listener = undefined
    this.deliver = undefined
    this.resync = undefined
    await Promise.all([
      listener?.end().catch(() => undefined),
      this.pool?.end().catch(() => undefined),
    ])
    this.pool = undefined
  }
}
