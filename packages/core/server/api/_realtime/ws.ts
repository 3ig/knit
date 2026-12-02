import { parseClientMessage, REALTIME_WS_PATH, type RealtimeControlMessage } from '../../../shared/realtime'
import type { AuthSession } from '../../lib/auth'
import { getLogger } from '../../lib/logger'
import { getBroker, isTrustedOrigin, RealtimeConnection, type RealtimeBroker, type RealtimeMessage } from '../../lib/realtime'

/** What the upgrade hook leaves for the connection (crossws shares `context` between hooks). */
class Handshake {
  constructor(
    readonly session: AuthSession | null,
    readonly headers: Headers,
  ) {}
}

interface PeerState {
  connection: RealtimeConnection
  heartbeat: ReturnType<typeof setInterval>
  /** When the client last sent anything (a pong, usually). */
  lastSeen: number
}

/** Per peer, its state once the broker is ready (messages that arrive earlier wait for it). */
const peers = new Map<string, Promise<PeerState | undefined>>()
const log = () => getLogger('realtime')

/** A peer that sends more than this many bytes ahead of the client is closed as too slow. */
const MAX_BUFFERED_FACTOR = 64

/** The part of a crossws peer we use. */
interface Sendable {
  send: (data: string) => unknown
  close: (code?: number, reason?: string) => void
  readonly websocket: Partial<{ bufferedAmount: number }>
}

function sendJson(peer: Pick<Sendable, 'send'>, message: RealtimeControlMessage | RealtimeMessage): void {
  peer.send(JSON.stringify(message))
}

/** The origin the client connected to, as the CSRF guard computes it (proxy headers only with trustProxy). */
function requestOriginOf(url: string, headers: Headers): string {
  const parsed = new URL(url)
  if (useSecuritySettings().trustProxy) {
    const proto = headers.get('x-forwarded-proto')?.split(',')[0]?.trim()
    const host = headers.get('x-forwarded-host')?.split(',')[0]?.trim()
    if (proto) parsed.protocol = `${proto}:`
    if (host) parsed.host = host
  }
  return `${parsed.protocol === 'wss:' ? 'https:' : parsed.protocol === 'ws:' ? 'http:' : parsed.protocol}//${parsed.host}`
}

/** Starts a peer's connection and heartbeat. */
function createPeerState(peer: Sendable & { id: string }, handshake: Handshake, broker: RealtimeBroker): PeerState {
  const settings = useRealtimeSettings()
  const maxBuffered = settings.maxPayload * MAX_BUFFERED_FACTOR
  const connection = new RealtimeConnection(handshake.session, {
    broker,
    event: { path: REALTIME_WS_PATH, headers: handshake.headers },
    readSession: () => getRealtimeSession(handshake.headers),
    readOrganization: session => sessionOrganization(session),
    channels: useRealtimeChannels,
    send: (message) => {
      sendJson(peer, message)
      // The socket's own buffer grows without limit for a client that doesn't read.
      if ((peer.websocket.bufferedAmount ?? 0) > maxBuffered) connection.overflow()
    },
    onRevoked: (channel, verdict) => {
      sendJson(peer, { type: 'error', channel, status: verdict.status, message: verdict.message })
      sendJson(peer, { type: 'unsubscribed', channel })
    },
    onOverflow: () => {
      log().warn(`Realtime WebSocket client too slow; closing (peer ${peer.id})`)
      peer.close(1013, 'Too many pending messages')
    },
    onResync: () => sendJson(peer, { type: 'resync' }),
    onError: (error, context) => log().withError(error).warn(`Realtime ${context} failed (peer ${peer.id})`),
  })
  const heartbeatMs = settings.heartbeat * 1000
  const state: PeerState = {
    connection,
    lastSeen: Date.now(),
    heartbeat: setInterval(() => {
      // Two heartbeats without a word from the client: the connection is dead.
      if (Date.now() - state.lastSeen > heartbeatMs * 2.5) {
        peer.close(4408, 'Heartbeat timeout')
        return
      }
      try {
        sendJson(peer, { type: 'ping' })
      }
      catch {
        clearInterval(state.heartbeat)
      }
      connection.tick().catch(() => undefined)
    }, heartbeatMs),
  }
  return state
}

/**
 * WebSocket: `/api/_realtime/ws`. JSON frames:
 * - client → server: `{ type: 'subscribe' | 'unsubscribe', channel }`, `{ type: 'ping' }`
 * - server → client: `{ channel, event, data, id }` for events; `{ type: 'subscribed' | 'unsubscribed', channel }`,
 *   `{ type: 'error', channel?, status, message }`, `{ type: 'ping' | 'pong' }` and `{ type: 'resync' }`
 *   (messages may have been lost because the Postgres connection came back: refresh what you show).
 *
 * The handshake is refused (403) unless `Origin` is this site or a trusted origin (cross-site
 * WebSocket hijacking). The session cookie is read at upgrade and read again on every `subscribe`
 * and about once a minute; a channel the user may no longer read gets an `error` frame and an
 * `unsubscribed` frame, and nothing more is delivered on it. Answer each `ping` with a `pong` (any
 * frame counts): after about two and a half heartbeats of silence the server closes the socket
 * (4408). A client that falls more than 1000 messages behind is closed with 1013.
 */
export default defineWebSocketHandler({
  async upgrade(request) {
    const origin = request.headers.get('origin')
    const requestOrigin = requestOriginOf(request.url, request.headers)
    if (!isTrustedOrigin(origin, requestOrigin, [requestOrigin, ...trustedRequestOrigins()])) {
      log().warn(`Rejected cross-origin WebSocket from ${origin ?? 'unknown origin'}`)
      return new Response('Cross-origin WebSocket rejected', { status: 403, statusText: 'Forbidden' })
    }
    await useKnitReady()
    let session: AuthSession | null = null
    try {
      session = await getRealtimeSession(request.headers)
    }
    catch (error) {
      log().withError(error).warn('Could not read the session for a WebSocket')
    }
    request.context['knitHandshake'] = new Handshake(session, request.headers)
  },

  open(peer) {
    const handshake = peer.context['knitHandshake']
    if (!(handshake instanceof Handshake)) {
      peer.close(1011, 'Handshake missing')
      return
    }
    peers.set(peer.id, getBroker().then(broker => createPeerState(peer, handshake, broker)).catch((error: unknown) => {
      log().withError(error).error('Realtime broker unavailable for a WebSocket')
      peer.close(1011, 'Realtime unavailable')
      return undefined
    }))
  },

  async message(peer, raw) {
    const state = await peers.get(peer.id)
    if (!state) return
    state.lastSeen = Date.now()
    const { connection } = state
    let parsed: unknown
    try {
      parsed = JSON.parse(raw.text())
    }
    catch {
      parsed = null
    }
    const message = parseClientMessage(parsed)
    if (!message) {
      sendJson(peer, { type: 'error', status: 400, message: 'Expected {"type":"subscribe"|"unsubscribe","channel":"…"}' })
      return
    }
    if (message.type === 'ping') {
      sendJson(peer, { type: 'pong' })
      return
    }
    if (message.type === 'pong') return

    const { channel } = message
    if (message.type === 'unsubscribe') {
      connection.unsubscribe(channel)
      sendJson(peer, { type: 'unsubscribed', channel })
      return
    }
    if (connection.has(channel)) {
      sendJson(peer, { type: 'subscribed', channel })
      return
    }
    const settings = useRealtimeSettings()
    if (connection.channels.length >= settings.maxChannels) {
      sendJson(peer, { type: 'error', channel, status: 400, message: `At most ${settings.maxChannels} channels per connection` })
      return
    }
    // Every new subscription re-reads the session (and re-checks the channels already open), so a
    // signed-out, banned or de-permissioned user can't add channels on an old connection.
    await connection.revalidate()
    if (connection.isClosed) return
    const verdict = await connection.authorize(channel)
    if (connection.isClosed) return
    if (!verdict.ok) {
      sendJson(peer, { type: 'error', channel, status: verdict.status, message: verdict.message })
      return
    }
    if (connection.has(channel)) return
    connection.subscribe(channel, verdict.definition, verdict.ctx)
    sendJson(peer, { type: 'subscribed', channel })
  },

  close(peer) {
    const pending = peers.get(peer.id)
    peers.delete(peer.id)
    void pending?.then((state) => {
      if (!state) return
      clearInterval(state.heartbeat)
      state.connection.close()
    })
  },

  error(peer, error) {
    log().withError(error).warn(`WebSocket error (peer ${peer.id})`)
  },
})
