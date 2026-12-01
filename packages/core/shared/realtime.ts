/**
 * Realtime wire contract, shared by the server transports and the `useRealtime` client.
 *
 * SSE   GET  /api/_realtime/sse?channel=a&channel=b[&lastEventId=…]
 *       default `message` events carry a `RealtimeEnvelope` as JSON (with the SSE `id`);
 *       named events: `ready` (`RealtimeReady`) once subscribed, `ping` as heartbeat.
 * WS    /api/_realtime/ws
 *       client → server: `RealtimeClientMessage`; server → client: a `RealtimeEnvelope`
 *       (no `type` key) or a `RealtimeControlMessage` (has `type`).
 */

export const REALTIME_BASE = '/api/_realtime'
export const REALTIME_SSE_PATH = `${REALTIME_BASE}/sse`
export const REALTIME_WS_PATH = `${REALTIME_BASE}/ws`

/** Channel names: 1–200 chars of letters, digits and `_ - . : @`; `:` separates segments. */
export const CHANNEL_NAME_RE = /^[\w\-.:@]{1,200}$/

export function isValidChannelName(name: string): boolean {
  return CHANNEL_NAME_RE.test(name) && !name.split(':').some(segment => segment === '')
}

/** One event as delivered to subscribers. */
export interface RealtimeEnvelope<T = unknown> {
  channel: string
  event: string
  data: T
  /** Unique, roughly time-ordered id (also the SSE `id`, for `Last-Event-ID`). */
  id: string
}

/** Payload of the SSE `ready` event. `replayed` is `null` when no replay was asked for or possible. */
export interface RealtimeReady {
  channels: string[]
  replayed: number | null
}

export type RealtimeClientMessage =
  | { type: 'subscribe' | 'unsubscribe', channel: string }
  | { type: 'ping' }
  | { type: 'pong' }

export type RealtimeControlMessage =
  | { type: 'subscribed' | 'unsubscribed', channel: string }
  | { type: 'error', channel?: string, status: 400 | 401 | 403, message: string }
  | { type: 'ping' }
  | { type: 'pong' }

export type RealtimeTransport = 'sse' | 'ws'

/** `idle` before connecting (and during SSR), `reconnecting` while waiting to retry. */
export type RealtimeStatus = 'idle' | 'connecting' | 'open' | 'reconnecting' | 'closed'

/** Events `broadcastModel()` publishes. */
export const MODEL_EVENTS = ['created', 'updated', 'deleted'] as const
export type ModelEvent = (typeof MODEL_EVENTS)[number]

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Narrows a parsed WebSocket frame from the client. */
export function parseClientMessage(value: unknown): RealtimeClientMessage | null {
  if (!isRecord(value)) return null
  const { type, channel } = value
  if ((type === 'subscribe' || type === 'unsubscribe') && typeof channel === 'string') return { type, channel }
  if (type === 'ping' || type === 'pong') return { type }
  return null
}

/** Narrows a parsed server frame: an envelope (no `type`) or a control message. */
export function parseServerMessage(value: unknown): RealtimeEnvelope | RealtimeControlMessage | null {
  if (!isRecord(value)) return null
  if (typeof value['type'] === 'string') {
    const { type, channel, status, message } = value
    if ((type === 'subscribed' || type === 'unsubscribed') && typeof channel === 'string') return { type, channel }
    if (type === 'ping' || type === 'pong') return { type }
    if (type === 'error' && (status === 400 || status === 401 || status === 403) && typeof message === 'string') {
      return { type, status, message, ...(typeof channel === 'string' ? { channel } : {}) }
    }
    return null
  }
  return parseEnvelope(value)
}

export function parseEnvelope(value: unknown): RealtimeEnvelope | null {
  if (!isRecord(value)) return null
  const { channel, event, id } = value
  if (typeof channel !== 'string' || typeof event !== 'string' || typeof id !== 'string') return null
  return { channel, event, data: value['data'], id }
}
