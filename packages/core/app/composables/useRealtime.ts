/**
 * Live events from realtime channels (Server-Sent Events by default, or WebSocket).
 *
 *   const live = useRealtime(() => `comments:post:${post.value.id}`, {
 *     onEvent: e => console.info(e.event, e.data),
 *   })
 *   live.on('created', e => toast.add({ title: 'New comment' }))
 *   live.status.value  // 'idle' | 'connecting' | 'open' | 'reconnecting' | 'closed'
 *
 * Client-only: during SSR it returns inert refs (`status: 'idle'`). It connects on mount (or right
 * away outside a component), reconnects with exponential backoff, follows reactive channel names
 * and closes when the component or effect scope is disposed.
 */
import type { MaybeRefOrGetter, Ref } from 'vue'
import {
  parseEnvelope,
  parseServerMessage,
  REALTIME_SSE_PATH,
  REALTIME_WS_PATH,
  type RealtimeEnvelope,
  type RealtimeStatus,
  type RealtimeTransport,
} from '../../shared/realtime'

export type { RealtimeEnvelope, RealtimeStatus, RealtimeTransport } from '../../shared/realtime'

type ChannelInput = string | readonly string[] | null | undefined

export interface UseRealtimeOptions<T = unknown> {
  /** `sse` (default; plain HTTP, auto-resumes) or `ws` (one socket, per-channel subscribe). */
  transport?: RealtimeTransport
  /** Called for every event on every channel. */
  onEvent?: (event: RealtimeEnvelope<T>) => void
  /** Connect automatically (default true). Otherwise call `open()`. */
  immediate?: boolean
  /** Longest wait between reconnect attempts, in ms (default 30 000). */
  maxBackoff?: number
}

export interface RealtimeHandle<T = unknown> {
  status: Readonly<Ref<RealtimeStatus>>
  lastEvent: Readonly<Ref<RealtimeEnvelope<T> | null>>
  /** The last error the server reported (e.g. a denied WebSocket subscription), or `null`. */
  error: Readonly<Ref<string | null>>
  /** Adds a handler for one event name (`'*'` for all). Returns a function that removes it. */
  on: (event: string, handler: (event: RealtimeEnvelope<T>) => void) => () => void
  /** (Re)connects. */
  open: () => void
  /** Disconnects and stops reconnecting. */
  close: () => void
}

function normalizeChannels(value: ChannelInput): string[] {
  if (!value) return []
  const list = typeof value === 'string' ? [value] : [...value]
  return [...new Set(list.filter(Boolean))].sort()
}

export function useRealtime<T = unknown>(
  channels: MaybeRefOrGetter<ChannelInput>,
  options: UseRealtimeOptions<T> = {},
): RealtimeHandle<T> {
  const status = ref<RealtimeStatus>('idle')
  const lastEvent = shallowRef<RealtimeEnvelope<T> | null>(null)
  const error = ref<string | null>(null)
  const handlers = new Map<string, Set<(event: RealtimeEnvelope<T>) => void>>()

  const on = (name: string, handler: (event: RealtimeEnvelope<T>) => void): (() => void) => {
    let set = handlers.get(name)
    if (!set) {
      set = new Set()
      handlers.set(name, set)
    }
    set.add(handler)
    return () => handlers.get(name)?.delete(handler)
  }

  if (import.meta.server) {
    return { status, lastEvent, error, on, open: () => {}, close: () => {} }
  }

  const transport = options.transport ?? 'sse'
  const maxBackoff = options.maxBackoff ?? 30_000
  let source: EventSource | null = null
  let socket: WebSocket | null = null
  let retryTimer: ReturnType<typeof setTimeout> | null = null
  let attempts = 0
  let stopped = true
  let lastEventId: string | null = null
  let current: string[] = []

  const dispatch = (envelope: RealtimeEnvelope<T>): void => {
    lastEventId = envelope.id
    lastEvent.value = envelope
    options.onEvent?.(envelope)
    for (const name of [envelope.event, '*']) {
      for (const handler of [...(handlers.get(name) ?? [])]) handler(envelope)
    }
  }

  const teardown = (): void => {
    if (retryTimer) clearTimeout(retryTimer)
    retryTimer = null
    if (source) {
      source.onopen = source.onmessage = source.onerror = null
      source.close()
      source = null
    }
    if (socket) {
      socket.onopen = socket.onmessage = socket.onclose = socket.onerror = null
      socket.close()
      socket = null
    }
  }

  const scheduleReconnect = (): void => {
    teardown()
    if (stopped) return
    status.value = 'reconnecting'
    attempts++
    // Exponential backoff with jitter: ~1 s, 2 s, 4 s … up to maxBackoff.
    const base = Math.min(maxBackoff, 1000 * 2 ** Math.min(attempts - 1, 10))
    const delay = Math.round(base / 2 + Math.random() * base / 2)
    retryTimer = setTimeout(connect, delay)
  }

  const connectSse = (): void => {
    const params = new URLSearchParams()
    for (const channel of current) params.append('channel', channel)
    if (lastEventId) params.set('lastEventId', lastEventId)
    const es = new EventSource(`${REALTIME_SSE_PATH}?${params}`, { withCredentials: true })
    source = es
    es.addEventListener('ready', () => {
      attempts = 0
      error.value = null
      status.value = 'open'
    })
    es.onmessage = (message: MessageEvent<string>) => {
      try {
        const envelope = parseEnvelope(JSON.parse(message.data))
        if (envelope) dispatch(envelope as RealtimeEnvelope<T>)
      }
      catch {
        // Not JSON: ignore.
      }
    }
    // The browser's own retry ignores our backoff and the resume position: take over.
    es.onerror = () => scheduleReconnect()
  }

  const connectWs = (): void => {
    const url = new URL(REALTIME_WS_PATH, window.location.href)
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
    const ws = new WebSocket(url)
    socket = ws
    ws.onopen = () => {
      for (const channel of current) ws.send(JSON.stringify({ type: 'subscribe', channel }))
    }
    ws.onmessage = (message: MessageEvent) => {
      if (typeof message.data !== 'string') return
      let parsed: unknown
      try {
        parsed = JSON.parse(message.data)
      }
      catch {
        return
      }
      const frame = parseServerMessage(parsed)
      if (!frame) return
      if (!('type' in frame)) {
        dispatch(frame as RealtimeEnvelope<T>)
        return
      }
      if (frame.type === 'subscribed') {
        attempts = 0
        error.value = null
        status.value = 'open'
      }
      else if (frame.type === 'error') {
        error.value = frame.message
      }
      else if (frame.type === 'ping') {
        ws.send(JSON.stringify({ type: 'pong' }))
      }
    }
    ws.onclose = () => scheduleReconnect()
  }

  function connect(): void {
    teardown()
    current = normalizeChannels(toValue(channels))
    if (stopped || !current.length) {
      status.value = stopped ? 'closed' : 'idle'
      return
    }
    status.value = attempts ? 'reconnecting' : 'connecting'
    if (transport === 'ws') connectWs()
    else connectSse()
  }

  const open = (): void => {
    stopped = false
    attempts = 0
    connect()
  }

  const close = (): void => {
    stopped = true
    teardown()
    status.value = 'closed'
  }

  watch(() => normalizeChannels(toValue(channels)).join('\n'), (next, previous) => {
    if (next === previous || stopped) return
    lastEventId = null
    attempts = 0
    connect()
  })

  if (options.immediate !== false) {
    if (getCurrentInstance()) onMounted(open)
    else open()
  }
  if (getCurrentScope()) onScopeDispose(close)

  return { status, lastEvent, error, on, open, close }
}

/**
 * Keeps a list fresh: refreshes it (debounced) whenever a model event arrives on the channels.
 * Pair it with `broadcastModel()` on the server; the list re-reads through its own API, so
 * scoping and permissions stay exactly as for the first load.
 *
 *   const { items, refresh } = useResource<typeof comment>('comments').list({ … })
 *   useRealtimeModel({ refresh }, () => `comments:post:${post.value?.id}`)
 */
export function useRealtimeModel<T = unknown>(
  list: { refresh: () => Promise<unknown> | unknown },
  channels: MaybeRefOrGetter<ChannelInput>,
  options: UseRealtimeOptions<T> & { events?: readonly string[], debounce?: number } = {},
): RealtimeHandle<T> {
  const events = new Set(options.events ?? ['created', 'updated', 'deleted'])
  let timer: ReturnType<typeof setTimeout> | null = null
  const realtime = useRealtime<T>(channels, {
    ...options,
    onEvent: (event) => {
      options.onEvent?.(event)
      if (!events.has(event.event)) return
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => {
        timer = null
        Promise.resolve(list.refresh()).catch(() => undefined)
      }, options.debounce ?? 150)
    },
  })
  if (import.meta.client) {
    // After a reconnect, events sent while disconnected may be gone: re-read once.
    let wasOpen = false
    watch(realtime.status, (status) => {
      if (status !== 'open') return
      if (wasOpen) Promise.resolve(list.refresh()).catch(() => undefined)
      wasOpen = true
    })
    if (getCurrentScope()) {
      onScopeDispose(() => {
        if (timer) clearTimeout(timer)
      })
    }
  }
  return realtime
}
