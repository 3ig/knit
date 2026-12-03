/**
 * Realtime wire contract, shared by the server transports and the `useRealtime` client.
 *
 * SSE   GET  /api/_realtime/sse?channel=a&channel=b[&lastEventId=…]
 *       default `message` events carry a `RealtimeEnvelope` as JSON (with the SSE `id`);
 *       named events: `ready` (`RealtimeReady`) once subscribed, `ping` as heartbeat, `resync` when
 *       messages may have been lost (refresh), `close` (`{ reason }`) just before the server ends it.
 * WS    /api/_realtime/ws
 *       client → server: `RealtimeClientMessage`; server → client: a `RealtimeEnvelope`
 *       (no `type` key) or a `RealtimeControlMessage` (has `type`).
 */

/** @internal Base path of the realtime endpoints. */
export const REALTIME_BASE = '/api/_realtime'
/** @internal The Server-Sent Events endpoint: `GET` with one `channel` query parameter per channel. */
export const REALTIME_SSE_PATH = `${REALTIME_BASE}/sse`
/** @internal The WebSocket endpoint; subscriptions are sent as `RealtimeClientMessage` frames. */
export const REALTIME_WS_PATH = `${REALTIME_BASE}/ws`

/** Channel names: 1–200 chars of letters, digits and `_ - . : @`; `:` separates segments. */
export const CHANNEL_NAME_RE = /^[\w\-.:@]{1,200}$/

/**
 * True when `name` is a valid concrete channel name (see `CHANNEL_NAME_RE`) with no empty
 * `:` segment.
 */
export function isValidChannelName(name: string): boolean {
  return CHANNEL_NAME_RE.test(name) && !name.split(':').some(segment => segment === '')
}

/** One event as delivered to subscribers. */
export interface RealtimeEnvelope<T = unknown> {
  /** The channel it was published on, e.g. `comments:post:3`. */
  channel: string
  /** The event name, e.g. `created`. */
  event: string
  /** The payload, after a JSON round trip (dates are ISO strings). */
  data: T
  /** Unique, roughly time-ordered id (also the SSE `id`, for `Last-Event-ID`). */
  id: string
}

/** Payload of the SSE `ready` event. `replayed` is `null` when no replay was asked for or possible. */
export interface RealtimeReady {
  /** The channels the connection is subscribed to. */
  channels: string[]
  /** Messages replayed after `Last-Event-ID`, or `null`. */
  replayed: number | null
}

/** A WebSocket frame from the client: subscribe, unsubscribe or a heartbeat. */
export type RealtimeClientMessage
  = | { type: 'subscribe' | 'unsubscribe', channel: string }
    | { type: 'ping' }
    | { type: 'pong' }

/** A WebSocket frame from the server that is not an envelope: subscription results, errors, heartbeats. */
export type RealtimeControlMessage
  = | { type: 'subscribed' | 'unsubscribed', channel: string }
    | { type: 'error', channel?: string, status: 400 | 401 | 403, message: string }
    | { type: 'ping' }
    | { type: 'pong' }
  /** Messages may have been lost (the server's Postgres connection came back): refresh what you show. */
    | { type: 'resync' }

/** How `useRealtime()` connects: Server-Sent Events (`sse`) or WebSocket (`ws`). */
export type RealtimeTransport = 'sse' | 'ws'

/** `idle` before connecting (and during SSR), `reconnecting` while waiting to retry. */
export type RealtimeStatus = 'idle' | 'connecting' | 'open' | 'reconnecting' | 'closed'

/** Events `broadcastModel()` publishes. */
export const MODEL_EVENTS = ['created', 'updated', 'deleted'] as const
/** An event `broadcastModel()` publishes: `created`, `updated` or `deleted`. */
export type ModelEvent = (typeof MODEL_EVENTS)[number]

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Narrows a parsed WebSocket frame from the client.
 * @internal
 */
export function parseClientMessage(value: unknown): RealtimeClientMessage | null {
  if (!isRecord(value)) return null
  const { type, channel } = value
  if ((type === 'subscribe' || type === 'unsubscribe') && typeof channel === 'string') return { type, channel }
  if (type === 'ping' || type === 'pong') return { type }
  return null
}

/**
 * Narrows a parsed server frame: an envelope (no `type`) or a control message.
 * @internal
 */
export function parseServerMessage(value: unknown): RealtimeEnvelope | RealtimeControlMessage | null {
  if (!isRecord(value)) return null
  if (typeof value['type'] === 'string') {
    const { type, channel, status, message } = value
    if ((type === 'subscribed' || type === 'unsubscribed') && typeof channel === 'string') return { type, channel }
    if (type === 'ping' || type === 'pong' || type === 'resync') return { type }
    if (type === 'error' && (status === 400 || status === 401 || status === 403) && typeof message === 'string') {
      return { type, status, message, ...(typeof channel === 'string' ? { channel } : {}) }
    }
    return null
  }
  return parseEnvelope(value)
}

/**
 * Narrows a parsed value to a `RealtimeEnvelope`, or `null`.
 * @internal
 */
export function parseEnvelope(value: unknown): RealtimeEnvelope | null {
  if (!isRecord(value)) return null
  const { channel, event, id } = value
  if (typeof channel !== 'string' || typeof event !== 'string' || typeof id !== 'string') return null
  return { channel, event, data: value['data'], id }
}
