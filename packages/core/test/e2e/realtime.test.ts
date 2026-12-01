/**
 * End-to-end: realtime over SSE and WebSocket against the built app, using the example blog's
 * `comments:post:{id}` channel and `broadcastModel(comment)`: moderation-aware delivery, the
 * admin's "Approve selected" action, authorization, Last-Event-ID replay and the Origin check.
 */
import { randomBytes } from 'node:crypto'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { setup, url } from '@nuxt/test-utils/e2e'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { createTestClient, type TestClient } from '../../testing'
import { parseServerMessage, type RealtimeControlMessage, type RealtimeEnvelope, type RealtimeReady } from '../../shared/realtime'

Object.assign(process.env, {
  NUXT_KNIT_DATA_DIR: 'memory://',
  NUXT_KNIT_AUTO_MIGRATE: 'always',
  NUXT_KNIT_ALLOW_SETUP: 'always',
  NUXT_BETTER_AUTH_SECRET: randomBytes(32).toString('base64'),
  NUXT_KNIT_STORAGE_DIR: mkdtempSync(join(tmpdir(), 'knit-e2e-uploads-')),
})

await setup({
  rootDir: fileURLToPath(new URL('../../../../apps/web', import.meta.url)),
  server: true,
  browser: false,
})

const TIMEOUT = 5000

interface SseFrame {
  event: string
  id?: string
  data: string
}

/** A small SSE client over fetch (EventSource cannot send cookies from Node). */
interface SseStream {
  status: number
  /** The next frame matching `predicate` (frames before it are consumed). */
  next(predicate?: (frame: SseFrame) => boolean): Promise<SseFrame>
  /** Every frame received so far that matches. */
  seen(predicate: (frame: SseFrame) => boolean): SseFrame[]
  close(): void
}

const openStreams: (SseStream | WebSocket)[] = []

afterEach(() => {
  for (const s of openStreams.splice(0)) s.close()
})

async function openSse(client: TestClient | null, query: string, headers: Record<string, string> = {}): Promise<SseStream> {
  const controller = new AbortController()
  const response = await fetch(url(`/api/_realtime/sse?${query}`), {
    headers: { accept: 'text/event-stream', ...(client?.cookies ? { cookie: client.cookies } : {}), ...headers },
    signal: controller.signal,
  })
  const frames: SseFrame[] = []
  const all: SseFrame[] = []
  const waiters: (() => void)[] = []
  if (response.ok && response.body) {
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
    let buffer = ''
    void (async () => {
      try {
        for (;;) {
          const { value, done } = await reader.read()
          if (done) return
          buffer += value
          let end: number
          while ((end = buffer.indexOf('\n\n')) !== -1) {
            const block = buffer.slice(0, end)
            buffer = buffer.slice(end + 2)
            const frame: SseFrame = { event: 'message', data: '' }
            const data: string[] = []
            for (const line of block.split('\n')) {
              const colon = line.indexOf(':')
              if (colon <= 0) continue
              const field = line.slice(0, colon)
              const val = line.slice(colon + 1).replace(/^ /, '')
              if (field === 'event') frame.event = val
              else if (field === 'id') frame.id = val
              else if (field === 'data') data.push(val)
            }
            frame.data = data.join('\n')
            frames.push(frame)
            all.push(frame)
            for (const wake of waiters.splice(0)) wake()
          }
        }
      }
      catch {
        // Aborted.
      }
    })()
  }
  else {
    await response.body?.cancel()
  }
  const stream: SseStream = {
    status: response.status,
    async next(predicate = () => true) {
      const deadline = Date.now() + TIMEOUT
      for (;;) {
        const index = frames.findIndex(predicate)
        if (index !== -1) return frames.splice(0, index + 1).at(-1)!
        const left = deadline - Date.now()
        if (left <= 0) throw new Error('Timed out waiting for an SSE frame')
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, left)
          waiters.push(() => {
            clearTimeout(timer)
            resolve()
          })
        })
      }
    },
    seen: predicate => all.filter(predicate),
    close: () => controller.abort(),
  }
  openStreams.push(stream)
  return stream
}

const envelopeOf = (frame: SseFrame): RealtimeEnvelope => JSON.parse(frame.data) as RealtimeEnvelope
const isEvent = (frame: SseFrame): boolean => frame.event === 'message'

type ServerFrame = RealtimeEnvelope | RealtimeControlMessage

/** Node's WebSocket (undici) accepts handshake headers, unlike the browser API it is typed as. */
const NodeWebSocket = WebSocket as unknown as new (url: string, init: { headers: Record<string, string> }) => WebSocket

/** Opens a WebSocket (Node's global, undici-based) and collects its JSON frames. */
function openWs(headers: Record<string, string>): { ws: WebSocket, opened: Promise<boolean>, next: (predicate: (f: ServerFrame) => boolean) => Promise<ServerFrame> } {
  const target = url('/api/_realtime/ws').replace(/^http/, 'ws')
  const ws = new NodeWebSocket(target, { headers })
  openStreams.push(ws)
  const frames: ServerFrame[] = []
  const waiters: (() => void)[] = []
  ws.addEventListener('message', (event: MessageEvent) => {
    const frame = parseServerMessage(JSON.parse(String(event.data)))
    if (!frame) return
    frames.push(frame)
    for (const wake of waiters.splice(0)) wake()
  })
  const opened = new Promise<boolean>((resolve) => {
    ws.addEventListener('open', () => resolve(true))
    ws.addEventListener('error', () => resolve(false))
    ws.addEventListener('close', () => resolve(false))
  })
  return {
    ws,
    opened,
    async next(predicate) {
      const deadline = Date.now() + TIMEOUT
      for (;;) {
        const index = frames.findIndex(predicate)
        if (index !== -1) return frames.splice(0, index + 1).at(-1)!
        const left = deadline - Date.now()
        if (left <= 0) throw new Error('Timed out waiting for a WebSocket frame')
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, left)
          waiters.push(() => {
            clearTimeout(timer)
            resolve()
          })
        })
      }
    },
  }
}

describe('realtime (SSE + WebSocket)', () => {
  let admin: TestClient
  let ann: TestClient
  let postId: number
  let channel: string
  let origin: string

  beforeAll(async () => {
    origin = new URL(url('/')).origin
    admin = createTestClient(url('/'))
    ann = createTestClient(url('/'))
    expect((await admin.post('/api/_knit/setup', { name: 'Ada', email: 'ada@example.com', password: 'correct-horse-battery' })).status).toBe(201)
    await admin.signIn('ada@example.com', 'correct-horse-battery')
    postId = (await admin.post<{ id: number }>('/api/_admin/blog_post', { title: 'Live post', slug: 'live-post', body: 'Hi', published: true })).data.id
    expect((await ann.post('/api/auth/sign-up/email', { name: 'Ann', email: 'ann@example.com', password: 'ann-password-12' })).status).toBe(200)
    channel = `comments:post:${postId}`
  })

  const comment = async (body: string): Promise<number> => {
    const res = await ann.post<{ id: number }>('/api/r/comments', { postId, body })
    expect(res.status).toBe(201)
    return res.data.id
  }
  const approve = async (id: number): Promise<void> => {
    const res = await admin.post('/api/_admin/blog_comment/_actions/approve', { ids: [id] })
    expect(res.status).toBe(200)
  }

  it('rejects SSE requests without channels, for unknown channels, and when the rule denies', async () => {
    expect((await openSse(null, '')).status).toBe(400)
    expect((await openSse(admin, 'channel=nope')).status).toBe(403)
    expect((await openSse(null, `channel=${channel}&channel=nope`)).status).toBe(403)
    expect((await openSse(null, 'channel=comments:post:abc')).status).toBe(401)
    expect((await openSse(ann, 'channel=comments:post:abc')).status).toBe(403)
  })

  it('streams a pending comment to its author only, and its approval to visitors', async () => {
    const visitor = await openSse(null, `channel=${channel}`)
    const author = await openSse(ann, `channel=${channel}`)
    expect(visitor.status).toBe(200)
    expect(JSON.parse((await visitor.next(f => f.event === 'ready')).data)).toEqual({ channels: [channel], replayed: null } satisfies RealtimeReady)
    await author.next(f => f.event === 'ready')

    const id = await comment('Live from the e2e suite')
    const created = envelopeOf(await author.next(isEvent))
    expect(created).toMatchObject({ channel, event: 'created', data: { id, approved: false } })

    await approve(id) // the admin's "Approve selected" action, through useModel
    const approved = await visitor.next(isEvent)
    expect(approved.id).toBeTruthy()
    // The visitor's first event is the approval: the pending `created` was filtered out.
    expect(envelopeOf(approved)).toMatchObject({ channel, event: 'updated', id: approved.id, data: { id, approved: true } })
    expect(visitor.seen(f => isEvent(f) && envelopeOf(f).event === 'created')).toEqual([])
  })

  it('replays what a reconnecting SSE client missed (Last-Event-ID)', async () => {
    const first = await openSse(null, `channel=${channel}`)
    await first.next(f => f.event === 'ready')
    const a = await comment('Replay one')
    await approve(a)
    const seen = await first.next(isEvent)
    first.close()

    const b = await comment('Replay two')
    await approve(b)
    const resumed = await openSse(null, `channel=${channel}`, { 'last-event-id': seen.id! })
    expect(JSON.parse((await resumed.next(f => f.event === 'ready')).data)).toMatchObject({ replayed: 1 })
    expect(envelopeOf(await resumed.next(isEvent))).toMatchObject({ event: 'updated', data: { id: b, approved: true } })
  })

  it('delivers over WebSocket after subscribe, and refuses unknown channels', async () => {
    const socket = openWs({ origin })
    expect(await socket.opened).toBe(true)
    socket.ws.send(JSON.stringify({ type: 'subscribe', channel: 'nope' }))
    expect(await socket.next(f => 'type' in f && f.type === 'error')).toMatchObject({ type: 'error', channel: 'nope', status: 403 })
    socket.ws.send(JSON.stringify({ type: 'subscribe', channel }))
    expect(await socket.next(f => 'type' in f && f.type === 'subscribed')).toEqual({ type: 'subscribed', channel })

    const id = await comment('Over the socket')
    await approve(id)
    expect(await socket.next(f => !('type' in f))).toMatchObject({ channel, event: 'updated', data: { id, approved: true } })
  })

  it('authenticates WebSocket subscriptions with the session cookie', async () => {
    const socket = openWs({ origin, cookie: ann.cookies })
    expect(await socket.opened).toBe(true)
    socket.ws.send(JSON.stringify({ type: 'subscribe', channel }))
    await socket.next(f => 'type' in f && f.type === 'subscribed')
    const id = await comment('Mine, pending')
    expect(await socket.next(f => !('type' in f))).toMatchObject({ event: 'created', data: { id, approved: false } })
  })

  it('re-reads the WebSocket session on subscribe: after sign-out the socket is a visitor', async () => {
    const device = createTestClient(url('/'))
    await device.signIn('ann@example.com', 'ann-password-12')
    const socket = openWs({ origin, cookie: device.cookies })
    expect(await socket.opened).toBe(true)
    socket.ws.send(JSON.stringify({ type: 'subscribe', channel }))
    await socket.next(f => 'type' in f && f.type === 'subscribed')
    const before = await comment('Pending, seen while signed in')
    expect(await socket.next(f => !('type' in f))).toMatchObject({ event: 'created', data: { id: before } })

    await device.signOut()
    // A new subscription re-reads the session for every channel on the socket.
    const other = `comments:post:${postId + 1000}`
    socket.ws.send(JSON.stringify({ type: 'subscribe', channel: other }))
    await socket.next(f => 'type' in f && f.type === 'subscribed' && f.channel === other)

    const after = await comment('Pending, after sign-out') // posted from Ann's other session
    await approve(after)
    // The pending `created` no longer reaches the signed-out socket; the approval does.
    const next = await socket.next(f => !('type' in f))
    expect(next).toMatchObject({ event: 'updated', data: { id: after, approved: true } })
  })

  it('rejects a cross-origin WebSocket handshake', async () => {
    const socket = openWs({ origin: 'https://evil.example', cookie: ann.cookies })
    expect(await socket.opened).toBe(false)
  })
})
