import type { RealtimeReady } from '../../../shared/realtime'
import { getBroker, RealtimeConnection, type ChannelVerdict, type RealtimeMessage } from '../../lib/realtime'

/**
 * Server-Sent Events: `GET /api/_realtime/sse?channel=a&channel=b`.
 *
 * Every channel is authorized up front (401/403 for the whole request otherwise). Events arrive as
 * default `message` events whose data is a `RealtimeEnvelope`; a `ready` event follows the
 * subscription and `ping` events keep proxies from closing an idle stream. On reconnect, the
 * `Last-Event-ID` header (or `?lastEventId=`) replays what this process still has in memory.
 *
 * The session is re-read about once a minute (on a heartbeat): when it is gone, banned, or no
 * longer passes a channel's `authorize` rule, the stream ends. It also ends when more than 1000
 * messages are waiting for a slow client. Before ending, the server sends a `close` event
 * (`{ reason }`). A `resync` event means messages may have been lost (the Postgres connection
 * came back): refresh what you show.
 */
export default defineEventHandler(async (event) => {
  const settings = useRealtimeSettings()
  const query = getQuery(event)
  const raw = query['channel']
  const names = [...new Set((Array.isArray(raw) ? raw : [raw]).filter((v): v is string => typeof v === 'string' && v !== ''))]
  if (!names.length) throw createError({ statusCode: 400, statusMessage: 'Pass at least one ?channel=' })
  if (names.length > settings.maxChannels) {
    throw createError({ statusCode: 400, statusMessage: `At most ${settings.maxChannels} channels per connection` })
  }

  const session = await getAuthSession(event)
  const log = useRequestLogger(event)
  const broker = await getBroker()

  // Assigned once, below; `end` and `send` close over it before it exists.
  // eslint-disable-next-line prefer-const
  let stream: ReturnType<typeof createEventStream> | undefined
  let ended = false
  /** Tells the client why and ends the stream; the client reconnects (and is re-authorized). */
  const end = (reason: string): void => {
    if (ended) return
    ended = true
    connection.close()
    const current = stream
    if (!current) return
    current.push({ event: 'close', data: JSON.stringify({ reason }) })
      .catch(() => undefined)
      .finally(() => {
        current.close().catch(() => undefined)
      })
  }

  const connection = new RealtimeConnection(session, {
    broker,
    event,
    // A fresh read (not the per-request cache), so a signed-out or banned user is noticed.
    readSession: () => getRealtimeSession(event.headers),
    readOrganization: session => sessionOrganization(session),
    channels: useRealtimeChannels,
    send: async (message) => {
      if (!ended) await stream?.push({ id: message.id, data: JSON.stringify(message) })
    },
    onRevoked: (channel, verdict) => end(`${verdict.message} (${channel})`),
    onOverflow: () => {
      log.warn('Realtime SSE client too slow; closing the stream')
      end('Too many pending messages')
    },
    onResync: () => {
      stream?.push({ event: 'resync', data: String(Date.now()) }).catch(() => undefined)
    },
    onError: (error, context) => log.withError(error).warn(`Realtime ${context} failed`),
  })

  const verdicts: Extract<ChannelVerdict, { ok: true }>[] = []
  for (const name of names) {
    const verdict = await connection.authorize(name)
    if (!verdict.ok) {
      connection.close()
      throw createError({ statusCode: verdict.status, statusMessage: verdict.message })
    }
    verdicts.push(verdict)
  }

  // nginx and similar proxies buffer responses unless told otherwise.
  setResponseHeader(event, 'X-Accel-Buffering', 'no')
  stream = createEventStream(event)
  const out = stream

  // Subscribing and reading the replay history happen in the same tick, so nothing is missed or
  // sent twice. `ready` and the replay go first; live messages queue behind them, one at a time
  // and in order even when a channel filter is async.
  names.forEach((name, i) => connection.subscribe(name, verdicts[i]!.definition, verdicts[i]!.ctx))
  const lastEventId = getRequestHeader(event, 'last-event-id') ?? (typeof query['lastEventId'] === 'string' ? query['lastEventId'] : undefined)
  const history = lastEventId ? broker.since(lastEventId, new Set(names)) : null
  connection.enqueue(async () => {
    const replay: RealtimeMessage[] = []
    for (const message of history ?? []) {
      const prepared = await connection.prepare(message)
      if (prepared) replay.push(prepared)
    }
    const ready: RealtimeReady = { channels: names, replayed: history ? replay.length : null }
    await out.push({ event: 'ready', data: JSON.stringify(ready) })
    for (const message of replay) {
      if (!ended) await out.push({ id: message.id, data: JSON.stringify(message) })
    }
  })

  const heartbeat = setInterval(() => {
    out.push({ event: 'ping', data: String(Date.now()) }).catch(() => undefined)
    connection.tick().catch(() => undefined)
  }, settings.heartbeat * 1000)

  out.onClosed(async () => {
    ended = true
    clearInterval(heartbeat)
    connection.close()
    await out.close()
  })

  return out.send()
})
