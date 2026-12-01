import { parseClientMessage, REALTIME_WS_PATH, type RealtimeControlMessage } from '../../../shared/realtime'
import type { AuthSession } from '../../lib/auth'
import { getLogger } from '../../lib/logger'
import {
  authorizeChannel,
  filterForSubscriber,
  getBroker,
  isTrustedOrigin,
  type ChannelContext,
  type ChannelDefinition,
  type RealtimeMessage,
} from '../../lib/realtime'

/** What the upgrade hook leaves for the connection (crossws shares `context` between hooks). */
class Handshake {
  constructor(
    readonly session: AuthSession | null,
    readonly headers: Headers,
  ) {}
}

interface PeerState {
  handshake: Handshake
  subscriptions: Map<string, { definition: ChannelDefinition, ctx: ChannelContext, unsubscribe: () => void }>
  queue: Promise<void>
  heartbeat: ReturnType<typeof setInterval>
  closed: boolean
}

const peers = new Map<string, PeerState>()
const log = () => getLogger('realtime')

/** The part of a crossws peer we send through. */
interface Sendable {
  send: (data: string) => unknown
}

function sendJson(peer: Sendable, message: RealtimeControlMessage | RealtimeMessage): void {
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

/**
 * WebSocket: `/api/_realtime/ws`. JSON frames:
 * - client → server: `{ type: 'subscribe' | 'unsubscribe', channel }`, `{ type: 'ping' }`
 * - server → client: `{ channel, event, data, id }` for events; `{ type: 'subscribed' | 'unsubscribed', channel }`,
 *   `{ type: 'error', channel?, status, message }` and `{ type: 'ping' | 'pong' }` otherwise.
 *
 * The handshake is refused (403) unless `Origin` is this site or a trusted origin (cross-site
 * WebSocket hijacking); the session cookie is read once, at upgrade.
 */
export default defineWebSocketHandler({
  async upgrade(request) {
    const origin = request.headers.get('origin')
    const requestOrigin = requestOriginOf(request.url, request.headers)
    if (!isTrustedOrigin(origin, requestOrigin, [requestOrigin, ...trustedRequestOrigins()])) {
      log().warn(`Rejected cross-origin WebSocket from ${origin ?? 'unknown origin'}`)
      return new Response('Cross-origin WebSocket rejected', { status: 403, statusText: 'Forbidden' })
    }
    await useFrameworkReady()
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
    const heartbeat = setInterval(() => {
      try {
        sendJson(peer, { type: 'ping' })
      }
      catch {
        clearInterval(heartbeat)
      }
    }, useRealtimeSettings().heartbeat * 1000)
    peers.set(peer.id, { handshake, subscriptions: new Map(), queue: Promise.resolve(), heartbeat, closed: false })
  },

  async message(peer, raw) {
    const state = peers.get(peer.id)
    if (!state) return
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
      state.subscriptions.get(channel)?.unsubscribe()
      state.subscriptions.delete(channel)
      sendJson(peer, { type: 'unsubscribed', channel })
      return
    }
    if (state.subscriptions.has(channel)) {
      sendJson(peer, { type: 'subscribed', channel })
      return
    }
    const settings = useRealtimeSettings()
    if (state.subscriptions.size >= settings.maxChannels) {
      sendJson(peer, { type: 'error', channel, status: 400, message: `At most ${settings.maxChannels} channels per connection` })
      return
    }
    const verdict = await authorizeChannel(
      channel,
      state.handshake.session,
      { path: REALTIME_WS_PATH, headers: state.handshake.headers },
      useRealtimeChannels(),
    )
    if (state.closed) return
    if (!verdict.ok) {
      sendJson(peer, { type: 'error', channel, status: verdict.status, message: verdict.message })
      return
    }
    const broker = await getBroker()
    if (state.closed || state.subscriptions.has(channel)) return
    const deliver = (event: RealtimeMessage): void => {
      state.queue = state.queue.then(async () => {
        if (state.closed || !state.subscriptions.has(channel)) return
        try {
          const out = await filterForSubscriber(verdict.definition, event, verdict.ctx)
          if (out && !state.closed) sendJson(peer, out)
        }
        catch (error) {
          log().withError(error).warn(`Realtime filter failed on "${channel}"`)
        }
      })
    }
    state.subscriptions.set(channel, { definition: verdict.definition, ctx: verdict.ctx, unsubscribe: broker.subscribe(channel, deliver) })
    sendJson(peer, { type: 'subscribed', channel })
  },

  close(peer) {
    const state = peers.get(peer.id)
    if (!state) return
    state.closed = true
    clearInterval(state.heartbeat)
    for (const subscription of state.subscriptions.values()) subscription.unsubscribe()
    state.subscriptions.clear()
    peers.delete(peer.id)
  },

  error(peer, error) {
    log().withError(error).warn(`WebSocket error (peer ${peer.id})`)
  },
})
