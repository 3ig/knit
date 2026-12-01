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
 * meanwhile. Notifications are not persisted.
 */
import type pg from 'pg'
import { parseEnvelope } from '../../../shared/realtime'
import { getLogger } from '../logger'
import type { RealtimeBackend } from './broker'
import type { RealtimeMessage } from './channels'

/** The Postgres notification channel all Knit realtime traffic goes through. */
export const NOTIFY_CHANNEL = 'knit_realtime'
/** Postgres rejects payloads of 8000 bytes or more. */
export const NOTIFY_LIMIT = 8000
/** Base64 characters per chunk (leaves room for the chunk envelope). */
export const CHUNK_SIZE = 7000
const CHUNK_TTL_MS = 30_000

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
    if (!chunk) return parseEnvelope(parsed)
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
      return parseEnvelope(JSON.parse(Buffer.from(entry.parts.join(''), 'base64').toString('utf8')))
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
  private readonly decoder = new NotificationDecoder()
  private closed = false
  private retryTimer: ReturnType<typeof setTimeout> | undefined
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

  async start(deliver: (message: RealtimeMessage) => void): Promise<void> {
    this.deliver = deliver
    await this.connect()
  }

  private async connect(): Promise<void> {
    if (this.closed) return
    const { Client } = await this.pg()
    // LISTEN belongs to one server session: behind a transaction pooler, use the direct URL.
    const client = new Client({ connectionString: this.options.listenUrl ?? this.options.url, application_name: 'knit-realtime' })
    client.on('notification', (notification) => {
      if (notification.channel !== NOTIFY_CHANNEL || !notification.payload) return
      const message = this.decoder.push(notification.payload)
      if (message) this.deliver?.(message)
    })
    const lost = (error?: Error): void => {
      if (this.listener !== client) return
      this.listener = undefined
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
      client.end().catch(() => undefined)
      if (this.attempts === 0) throw error
      getLogger('realtime').withError(error).warn('Realtime LISTEN reconnect failed')
      this.scheduleReconnect()
      return
    }
    if (this.closed) {
      await client.end().catch(() => undefined)
      return
    }
    this.listener = client
    if (this.attempts > 0) getLogger('realtime').info('Realtime LISTEN connection restored')
    this.attempts = 0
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
  }

  async close(): Promise<void> {
    this.closed = true
    if (this.retryTimer) clearTimeout(this.retryTimer)
    this.retryTimer = undefined
    const listener = this.listener
    this.listener = undefined
    this.deliver = undefined
    await Promise.all([
      listener?.end().catch(() => undefined),
      this.pool?.end().catch(() => undefined),
    ])
    this.pool = undefined
  }
}
