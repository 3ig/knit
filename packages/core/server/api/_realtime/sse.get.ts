import type { RealtimeReady } from '../../../shared/realtime'
import { authorizeChannel, filterForSubscriber, getBroker, type ChannelContext, type ChannelDefinition, type RealtimeMessage } from '../../lib/realtime'

interface Subscription {
  definition: ChannelDefinition
  ctx: ChannelContext
}

/**
 * Server-Sent Events: `GET /api/_realtime/sse?channel=a&channel=b`.
 *
 * Every channel is authorized up front (401/403 for the whole request otherwise). Events arrive as
 * default `message` events whose data is a `RealtimeEnvelope`; a `ready` event follows the
 * subscription and `ping` events keep proxies from closing an idle stream. On reconnect, the
 * `Last-Event-ID` header (or `?lastEventId=`) replays what this process still has in memory.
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
  const channels = useRealtimeChannels()
  const subscriptions = new Map<string, Subscription>()
  for (const name of names) {
    const verdict = await authorizeChannel(name, session, event, channels)
    if (!verdict.ok) throw createError({ statusCode: verdict.status, statusMessage: verdict.message })
    subscriptions.set(name, { definition: verdict.definition, ctx: verdict.ctx })
  }

  const log = useRequestLogger(event)
  const broker = await getBroker()
  // nginx and similar proxies buffer responses unless told otherwise.
  setResponseHeader(event, 'X-Accel-Buffering', 'no')
  const stream = createEventStream(event)

  let closed = false
  /** The message as this subscriber may see it (channel `filter`), or `null`. */
  const prepare = async (message: RealtimeMessage): Promise<RealtimeMessage | null> => {
    const subscription = subscriptions.get(message.channel)
    if (!subscription) return null
    try {
      return await filterForSubscriber(subscription.definition, message, subscription.ctx)
    }
    catch (error) {
      log.withError(error).warn(`Realtime filter failed on "${message.channel}"`)
      return null
    }
  }
  const write = async (message: RealtimeMessage | null): Promise<void> => {
    if (message && !closed) await stream.push({ id: message.id, data: JSON.stringify(message) })
  }

  // Subscribing and reading the replay history happen in the same tick, so nothing is missed or
  // sent twice. `ready` and the replay go first; live messages queue behind them, one at a time
  // and in order even when a channel filter is async.
  let queue: Promise<void> = Promise.resolve()
  const unsubscribers = names.map(name => broker.subscribe(name, (message) => {
    queue = queue.then(async () => write(closed ? null : await prepare(message))).catch(() => undefined)
  }))
  const lastEventId = getRequestHeader(event, 'last-event-id') ?? (typeof query['lastEventId'] === 'string' ? query['lastEventId'] : undefined)
  const history = lastEventId ? broker.since(lastEventId, new Set(names)) : null
  queue = queue.then(async () => {
    const replay: RealtimeMessage[] = []
    for (const message of history ?? []) {
      const out = await prepare(message)
      if (out) replay.push(out)
    }
    const ready: RealtimeReady = { channels: names, replayed: history ? replay.length : null }
    await stream.push({ event: 'ready', data: JSON.stringify(ready) })
    for (const message of replay) await write(message)
  }).catch(() => undefined)

  const heartbeat = setInterval(() => {
    stream.push({ event: 'ping', data: String(Date.now()) }).catch(() => undefined)
  }, settings.heartbeat * 1000)

  stream.onClosed(async () => {
    closed = true
    clearInterval(heartbeat)
    for (const unsubscribe of unsubscribers) unsubscribe()
    await stream.close()
  })

  return stream.send()
})
