/**
 * Realtime: channel patterns, authorization and filters (pure), the memory broker, the Postgres
 * NOTIFY codec, origin checks, and `broadcastModel` + `onCommit` against a real database.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { postComments } from '../../../../layers/example-blog/server/channels/comments'
import { discoverLayerModules, renderModulesBarrel } from '../../kernel/platform'
import { NO_ACCESS, type AuthAccess } from '../../shared/auth'
import { isValidChannelName, parseClientMessage, parseServerMessage } from '../../shared/realtime'
import type { AuthSession } from '../../server/lib/auth'
import { atomic, defineModelMeta, getModelMeta, onCommit, setModelDatabase, useModel, type ModelDatabase } from '../../server/lib/models'
import {
  authorizeChannel,
  broadcastModel,
  ChannelPatternError,
  closeRealtime,
  compileChannelPattern,
  configureRealtime,
  defineChannel,
  filterForSubscriber,
  getBroker,
  isTrustedOrigin,
  MemoryBackend,
  registerChannelModules,
  resolveChannel,
  resolveRealtimeSettings,
  RealtimeBroker,
  RealtimeError,
  DEFAULT_REALTIME_SETTINGS,
  clearChannels,
  getChannels,
  RealtimeConnection,
  type ChannelDefinition,
  type RealtimeBackend,
  type RealtimeMessage,
} from '../../server/lib/realtime'
import { localMessageContext } from '../../server/lib/realtime/broker'
import { CHUNK_SIZE, encodeNotifications, NOTIFY_LIMIT, NotificationDecoder } from '../../server/lib/realtime/postgres'
import { createTestDatabase, type TestDatabase } from '../../testing'
import { blogSchema, coreSchema, schema } from './fixtures'

interface Who {
  id?: string
  banned?: boolean
  access?: Partial<AuthAccess>
}

/** A session-shaped object with the fields channel rules read. */
function session(who: Who): AuthSession | null {
  if (!who.id) return null
  const access: AuthAccess = { ...NO_ACCESS, ...who.access }
  return {
    user: { id: who.id, name: who.id, email: `${who.id}@example.com`, banned: who.banned ?? false },
    session: { id: `s-${who.id}`, userId: who.id },
    access,
  } as unknown as AuthSession
}

const EVENT = { path: '/api/_realtime/sse', headers: new Headers() }
const MODERATOR: Who = { id: 'mod', access: { isStaff: true, permissions: ['blog.change_comment'] } }

describe('channel patterns', () => {
  it('matches literals, * and {params} segment by segment', () => {
    expect(compileChannelPattern('site').match('site')).toEqual({})
    expect(compileChannelPattern('site').match('site:x')).toBeNull()
    expect(compileChannelPattern('post:*').match('post:42')).toEqual({})
    expect(compileChannelPattern('post:*').match('post:42:x')).toBeNull()
    expect(compileChannelPattern('post:*').match('post:')).toBeNull()
    expect(compileChannelPattern('comments:post:{id}').match('comments:post:7')).toEqual({ id: '7' })
    expect(compileChannelPattern('a:{x}:b:{y}').match('a:1:b:2')).toEqual({ x: '1', y: '2' })
    expect(compileChannelPattern('a:{x}').match('a:bad name')).toBeNull()
  })

  it('rejects malformed patterns', () => {
    expect(() => compileChannelPattern('a::b')).toThrow(ChannelPatternError)
    expect(() => compileChannelPattern('a:{x}:{x}')).toThrow(/twice/)
    expect(() => compileChannelPattern('a:b*')).toThrow(ChannelPatternError)
    expect(() => compileChannelPattern('')).toThrow(ChannelPatternError)
  })

  it('validates channel names', () => {
    expect(isValidChannelName('comments:post:1')).toBe(true)
    expect(isValidChannelName('user@example.com:inbox')).toBe(true)
    expect(isValidChannelName('a b')).toBe(false)
    expect(isValidChannelName('a::b')).toBe(false)
    expect(isValidChannelName('x'.repeat(201))).toBe(false)
  })

  it('resolves the most specific declaration (exact > more literals > first)', () => {
    const any = defineChannel('post:*')
    const draft = defineChannel('post:drafts')
    const param = defineChannel('{kind}:{id}')
    const channels = [param, any, draft]
    expect(resolveChannel('post:drafts', channels)?.definition).toBe(draft)
    expect(resolveChannel('post:1', channels)?.definition).toBe(any)
    expect(resolveChannel('page:1', channels)).toMatchObject({ definition: param, params: { kind: 'page', id: '1' } })
    expect(resolveChannel('nope', channels)).toBeNull()
  })
})

describe('channel authorization', () => {
  const channels: ChannelDefinition[] = [
    defineChannel('private'),
    defineChannel('news', { authorize: 'public' }),
    defineChannel('staff:room', { authorize: 'staff' }),
    defineChannel('root:room', { authorize: 'superuser' }),
    defineChannel('mod:queue', { authorize: 'blog.change_comment' }),
    defineChannel('user:{id}', { authorize: ctx => ctx.user?.id === ctx.params.id }),
    defineChannel('either', { authorize: ['staff', ctx => ctx.user?.id === 'ann'] }),
    defineChannel('broken', { authorize: () => { throw new Error('boom') } }),
  ]
  const check = async (name: string, who: Who = {}) => {
    const verdict = await authorizeChannel(name, session(who), EVENT, channels)
    return verdict.ok ? 'ok' : verdict.status
  }

  it('defaults to authenticated', async () => {
    expect(await check('private')).toBe(401)
    expect(await check('private', { id: 'ann' })).toBe('ok')
    expect(await check('private', { id: 'ann', banned: true })).toBe(401)
  })

  it('applies levels, permissions, functions with params, and "any of" arrays', async () => {
    expect(await check('news')).toBe('ok')
    expect(await check('staff:room', { id: 'ann' })).toBe(403)
    expect(await check('staff:room', { id: 'sam', access: { isStaff: true } })).toBe('ok')
    expect(await check('root:room', { id: 'sam', access: { isStaff: true } })).toBe(403)
    expect(await check('root:room', { id: 'root', access: { isSuperuser: true, isStaff: true } })).toBe('ok')
    expect(await check('mod:queue', { id: 'ann' })).toBe(403)
    expect(await check('mod:queue', MODERATOR)).toBe('ok')
    expect(await check('user:ann', { id: 'ann' })).toBe('ok')
    expect(await check('user:ann', { id: 'bob' })).toBe(403)
    expect(await check('either', { id: 'ann' })).toBe('ok')
    expect(await check('either', { id: 'bob' })).toBe(403)
  })

  it('denies unknown channels, invalid names and rules that throw', async () => {
    expect(await check('unknown', MODERATOR)).toBe(403)
    expect(await check('user:a b', { id: 'a b' })).toBe(403)
    expect(await check('broken', { id: 'ann' })).toBe(403)
  })

  it('registers exported channels from discovered modules', () => {
    clearChannels()
    try {
      const other = defineChannel('other')
      expect(registerChannelModules({ 'blog/comments': { postComments, default: postComments, unrelated: 1 }, 'x/y': { other } })).toBe(2)
      expect(getChannels().map(c => c.name)).toEqual(['comments:post:{id}', 'other'])
    }
    finally {
      clearChannels()
    }
  })

  it('discovers server/channels/*.ts into a plain-JS barrel', () => {
    const blogRoot = new URL('../../../../layers/example-blog', import.meta.url).pathname
    const modules = discoverLayerModules([{ cwd: blogRoot, config: { name: 'example-blog' } }], 'channels')
    expect(modules.map(m => m.id)).toEqual(['example-blog/comments'])
    expect(renderModulesBarrel(modules, 'channelModules')).toContain('export const channelModules = {')
  })
})

describe('the blog comments channel', () => {
  it('is public for numeric post ids only', async () => {
    expect((await authorizeChannel('comments:post:abc', null, EVENT, [postComments])).ok).toBe(false)
    expect((await authorizeChannel('comments:post:1', null, EVENT, [postComments])).ok).toBe(true)
  })
})

describe('memory broker', () => {
  let broker: RealtimeBroker
  beforeEach(() => {
    broker = new RealtimeBroker(new MemoryBackend(), { ...DEFAULT_REALTIME_SETTINGS, history: 3, maxPayload: 512 })
  })
  afterEach(async () => {
    await broker.close()
  })

  it('delivers to subscribers of that exact channel, as JSON', async () => {
    const a: RealtimeMessage[] = []
    const b: RealtimeMessage[] = []
    const off = broker.subscribe('a', m => a.push(m))
    broker.subscribe('b', m => b.push(m))
    const sent = await broker.publish('a', 'created', { at: new Date('2026-01-01T00:00:00Z') })
    expect(a).toEqual([{ channel: 'a', event: 'created', id: sent.id, data: { at: '2026-01-01T00:00:00.000Z' } }])
    expect(b).toEqual([])
    off()
    await broker.publish('a', 'again', null)
    expect(a).toHaveLength(1)
    expect(broker.listenerCount).toBe(1)
  })

  it('keeps one listener failure from affecting the others', async () => {
    const got: string[] = []
    broker.subscribe('a', () => { throw new Error('listener bug') })
    broker.subscribe('a', m => got.push(m.event))
    await broker.publish('a', 'x', 1)
    expect(got).toEqual(['x'])
  })

  it('rejects invalid channels, events and oversized payloads', async () => {
    await expect(broker.publish('a b', 'x', 1)).rejects.toThrow(RealtimeError)
    await expect(broker.publish('a', '', 1)).rejects.toThrow(RealtimeError)
    await expect(broker.publish('a', 'x', 'y'.repeat(600))).rejects.toThrow(/byte limit/)
  })

  it('replays recent history after a known id (Last-Event-ID), filtered by channel', async () => {
    const first = await broker.publish('a', '1', 1)
    await broker.publish('b', '2', 2)
    await broker.publish('a', '3', 3)
    expect(broker.since(first.id, new Set(['a']))?.map(m => m.event)).toEqual(['3'])
    expect(broker.since('unknown', new Set(['a']))).toBeNull()
    await broker.publish('a', '4', 4) // history holds 3: `first` drops out
    expect(broker.since(first.id, new Set(['a']))).toBeNull()
  })

  it('generates unique, time-ordered ids', async () => {
    const ids = await Promise.all(Array.from({ length: 50 }, (_, i) => broker.publish('a', 'e', i).then(m => m.id)))
    expect(new Set(ids).size).toBe(50)
  })
})

describe('realtime settings', () => {
  it('parses env strings and rejects unknown backends', () => {
    expect(resolveRealtimeSettings({ backend: 'postgres', maxPayload: '1000', heartbeat: 'x', history: '0' }))
      .toMatchObject({ backend: 'postgres', maxPayload: 1000, heartbeat: DEFAULT_REALTIME_SETTINGS.heartbeat, history: 0 })
    expect(resolveRealtimeSettings({}).backend).toBe('memory')
    expect(() => resolveRealtimeSettings({ backend: 'redis' })).toThrow(/Unknown realtime backend/)
  })

  it('refuses the postgres backend without a postgres URL', async () => {
    await expect(configureRealtime({ backend: 'postgres' })).rejects.toThrow(/DATABASE_URL/)
    await closeRealtime()
  })
})

describe('postgres NOTIFY codec', () => {
  const message = (size: number): RealtimeMessage => ({ channel: 'c', event: 'e', id: `id-${size}`, data: 'é'.repeat(size) })

  it('sends small messages as one payload', () => {
    const msg = message(10)
    const payloads = encodeNotifications(msg)
    expect(payloads).toHaveLength(1)
    expect(new NotificationDecoder().push(payloads[0]!)).toEqual(msg)
  })

  it('chunks large messages under the 8000-byte limit and reassembles them in any order', () => {
    const msg = message(20_000) // multi-byte characters: 40 000+ bytes
    const payloads = encodeNotifications(msg)
    expect(payloads.length).toBe(Math.ceil(Buffer.from(JSON.stringify(msg)).toString('base64').length / CHUNK_SIZE))
    for (const p of payloads) expect(Buffer.byteLength(p)).toBeLessThan(NOTIFY_LIMIT)
    const decoder = new NotificationDecoder()
    const shuffled = [...payloads].reverse()
    const results = shuffled.map(p => decoder.push(p))
    expect(results.slice(0, -1).every(r => r === null)).toBe(true)
    expect(results.at(-1)).toEqual(msg)
    expect(decoder.pending).toBe(0)
  })

  it('ignores garbage and drops incomplete messages after 30 s', () => {
    const decoder = new NotificationDecoder()
    expect(decoder.push('not json')).toBeNull()
    expect(decoder.push('{"chunk":{"c":"x","i":5,"n":2,"d":""}}')).toBeNull()
    const [first] = encodeNotifications(message(20_000))
    decoder.push(first!, 0)
    expect(decoder.pending).toBe(1)
    decoder.prune(31_000)
    expect(decoder.pending).toBe(0)
  })
})

describe('origin check (cross-site WebSocket hijacking)', () => {
  it('allows same-origin, trusted and Origin-less handshakes only', () => {
    const self = 'http://localhost:3000'
    expect(isTrustedOrigin(self, self, [])).toBe(true)
    expect(isTrustedOrigin('http://LOCALHOST:3000/', self, [])).toBe(true)
    expect(isTrustedOrigin(undefined, self, [])).toBe(true)
    expect(isTrustedOrigin('https://evil.example', self, [])).toBe(false)
    expect(isTrustedOrigin('null', self, [])).toBe(false)
    expect(isTrustedOrigin('http://localhost:3001', self, [])).toBe(false)
    expect(isTrustedOrigin('https://app.example.com', self, ['https://app.example.com'])).toBe(true)
  })

  it('narrows client and server frames', () => {
    expect(parseClientMessage({ type: 'subscribe', channel: 'a' })).toEqual({ type: 'subscribe', channel: 'a' })
    expect(parseClientMessage({ type: 'subscribe' })).toBeNull()
    expect(parseClientMessage('subscribe')).toBeNull()
    expect(parseServerMessage({ channel: 'a', event: 'e', id: '1', data: 2 })).toEqual({ channel: 'a', event: 'e', id: '1', data: 2 })
    expect(parseServerMessage({ type: 'error', status: 403, message: 'no' })).toEqual({ type: 'error', status: 403, message: 'no' })
  })
})

describe('onCommit and broadcastModel', () => {
  let t: TestDatabase<typeof schema>
  let postId: number
  let received: RealtimeMessage[]
  let off: () => void
  const db = (): ModelDatabase => t.db as unknown as ModelDatabase

  beforeAll(async () => {
    t = await createTestDatabase({ schema })
    await configureRealtime({ backend: 'memory' })
  })
  afterAll(async () => {
    await closeRealtime()
    await t.close()
  })
  beforeEach(async () => {
    await t.reset()
    await t.db.insert(coreSchema.user).values({ id: 'ann', name: 'Ann', email: 'ann@example.com' })
    const [post] = await t.db.insert(blogSchema.post).values({ title: 'Hello', slug: 'hello', body: 'Hi', published: true }).returning()
    postId = post!.id
    received = []
    off = (await getBroker()).subscribe(`comments:post:${postId}`, m => received.push(m))
  })
  afterEach(() => off())

  it('delivers comment events per subscriber under the comment policy (moderation), with no channel filter', async () => {
    setModelDatabase(t.db)
    try {
      await t.db.insert(coreSchema.user).values([
        { id: 'bob', name: 'Bob', email: 'bob@example.com' },
        { id: 'mod', name: 'Mod', email: 'mod@example.com' },
      ])
      const deliver = async (who: Who): Promise<RealtimeMessage | null> => {
        const verdict = await authorizeChannel(`comments:post:${postId}`, session(who), EVENT, [postComments])
        if (!verdict.ok) throw new Error(`denied: ${verdict.status}`)
        return filterForSubscriber(verdict.definition, received.at(-1)!, verdict.ctx)
      }
      const visitor: Who = {}
      const ann: Who = { id: 'ann' }
      const bob: Who = { id: 'bob' }
      const comments = useModel(blogSchema.comment, { db: db() })

      // Pending: only its author and moderators hear about it.
      const comment = await comments.create({ postId, authorId: 'ann', body: 'Pending for now' })
      expect(await deliver(visitor)).toBeNull()
      expect(await deliver(bob)).toBeNull()
      expect((await deliver(ann))?.event).toBe('created')
      expect((await deliver(MODERATOR))?.event).toBe('created')

      // Approved: everyone.
      await comments.update(comment.id, { approved: true })
      expect((await deliver(visitor))?.event).toBe('updated')
      expect((await deliver(bob))?.event).toBe('updated')

      // Unapproved again: it leaves the others' view, as a delete carrying only the id; the author still sees it.
      await comments.update(comment.id, { approved: false })
      expect(await deliver(visitor)).toMatchObject({ event: 'deleted', data: { id: comment.id } })
      expect((await deliver(visitor))?.data).toEqual({ id: comment.id })
      expect(await deliver(bob)).toMatchObject({ event: 'deleted', data: { id: comment.id } })
      expect((await deliver(ann))?.event).toBe('updated')
      expect((await deliver(MODERATOR))?.event).toBe('updated')

      // A pending comment edited by its author: a visitor who never saw it hears nothing.
      await comments.update(comment.id, { body: 'Edited while pending' })
      expect(await deliver(visitor)).toBeNull()
    }
    finally {
      setModelDatabase(undefined)
    }
  })

  it('runs callbacks after the outermost commit, and never after a rollback', async () => {
    const order: string[] = []
    await atomic(db(), async (tx) => {
      await onCommit(tx, () => { order.push('outer') })
      await atomic(tx, async (inner) => {
        await onCommit(inner, () => { order.push('inner') })
      })
      order.push('body done')
    })
    expect(order).toEqual(['body done', 'outer', 'inner'])

    await expect(atomic(db(), async (tx) => {
      await onCommit(tx, () => { order.push('rolled back') })
      throw new Error('abort')
    })).rejects.toThrow('abort')
    expect(order).not.toContain('rolled back')

    await onCommit(db(), () => { order.push('immediate') })
    expect(order.at(-1)).toBe('immediate')
  })

  it('publishes created / updated / deleted from the blog schema, after commit', async () => {
    const comments = useModel(blogSchema.comment, { db: db() })
    const created = await comments.create({ postId, authorId: 'ann', body: 'Hello there' })
    await comments.update(created.id, { approved: true })
    await comments.delete(created.id)
    expect(received.map(m => [m.event, m.data])).toEqual([
      ['created', { id: created.id, postId, authorId: 'ann', approved: false }],
      ['updated', { id: created.id, postId, authorId: 'ann', approved: true }],
      ['deleted', { id: created.id, postId, authorId: 'ann', approved: true }],
    ])
  })

  it('publishes nothing for a write that fails validation or rolls back', async () => {
    const comments = useModel(blogSchema.comment, { db: db() })
    await expect(comments.create({ postId, authorId: 'ann', body: 'x' })).rejects.toThrow()
    await expect(t.db.transaction(async (tx) => {
      await useModel(blogSchema.comment, { db: tx as unknown as ModelDatabase }).create({ postId, authorId: 'ann', body: 'Inside' })
      throw new Error('abort')
    })).rejects.toThrow('abort')
    // A model write nested in a raw transaction publishes when its savepoint is released (documented).
    expect(received.map(m => m.event)).toEqual(['created'])
    received = []
    await atomic(db(), async (tx) => {
      await useModel(blogSchema.comment, { db: tx }).create({ postId, authorId: 'ann', body: 'Atomic' })
      throw new Error('abort')
    }).catch(() => undefined)
    expect(received).toEqual([])
  })

  it('respects `events`, empty channels and disconnect', async () => {
    const extra: RealtimeMessage[] = []
    const offExtra = (await getBroker()).subscribe('only-deletes', m => extra.push(m))
    const disconnect = broadcastModel(blogSchema.comment, {
      events: ['deleted'],
      channel: row => (row.body.startsWith('skip') ? [] : 'only-deletes'),
      serialize: row => ({ id: row.id }),
    })
    try {
      const comments = useModel(blogSchema.comment, { db: db() })
      const kept = await comments.create({ postId, authorId: 'ann', body: 'keep me' })
      const skipped = await comments.create({ postId, authorId: 'ann', body: 'skip me' })
      await comments.delete(kept.id)
      await comments.delete(skipped.id)
      expect(extra.map(m => [m.event, m.data])).toEqual([['deleted', { id: kept.id }]])
    }
    finally {
      disconnect()
      offExtra()
    }
  })
})

// Runs only against a real server: KNIT_TEST_DATABASE_URL=postgres://user:pw@localhost:5432/db
const PG_URL = process.env.KNIT_TEST_DATABASE_URL
describe.skipIf(!PG_URL)('postgres backend (LISTEN/NOTIFY)', () => {
  it('shares events between brokers (processes), including chunked payloads', async () => {
    const { PostgresBackend } = await import('../../server/lib/realtime/postgres')
    const url = PG_URL ?? ''
    const settings = { ...DEFAULT_REALTIME_SETTINGS, backend: 'postgres' as const, url }
    const listener = new RealtimeBroker(new PostgresBackend({ url }), settings)
    const publisher = new RealtimeBroker(new PostgresBackend({ url }), settings)
    try {
      const got: RealtimeMessage[] = []
      const arrived = new Promise<void>((resolve) => {
        listener.subscribe('pg:test', (m) => {
          got.push(m)
          if (got.length === 2) resolve()
        })
      })
      await listener.start()
      const small = await publisher.publish('pg:test', 'small', { n: 1 })
      const large = await publisher.publish('pg:test', 'large', { text: 'ü'.repeat(12_000) })
      await arrived
      expect(got.map(m => m.id)).toEqual([small.id, large.id])
      expect(got[1]!.data).toEqual({ text: 'ü'.repeat(12_000) })
      expect(publisher.listenerCount).toBe(0)
    }
    finally {
      await Promise.all([listener.close(), publisher.close()])
    }
  })
})

describe('model broadcasts without the row in this process (replay, other instances)', () => {
  let t: TestDatabase<typeof schema>
  let postId: number
  let received: RealtimeMessage[]
  let off: () => void
  const db = (): ModelDatabase => t.db as unknown as ModelDatabase
  const original = getModelMeta(blogSchema.comment)

  beforeAll(async () => {
    t = await createTestDatabase({ schema })
    setModelDatabase(t.db)
    // History of one: the next message pushes a model message out, and its row context with it.
    await configureRealtime({ backend: 'memory', history: 1 })
  })
  afterAll(async () => {
    defineModelMeta(blogSchema.comment, original)
    setModelDatabase(undefined)
    await closeRealtime()
    await t.close()
  })
  beforeEach(async () => {
    await t.reset()
    await t.db.insert(coreSchema.user).values([
      { id: 'ann', name: 'Ann', email: 'ann@example.com' },
      { id: 'bob', name: 'Bob', email: 'bob@example.com' },
    ])
    const [post] = await t.db.insert(blogSchema.post).values({ title: 'Hello', slug: 'hello', body: 'Hi', published: true }).returning()
    postId = post!.id
    received = []
    off = (await getBroker()).subscribe(`comments:post:${postId}`, m => received.push(m))
  })
  afterEach(() => {
    off()
    defineModelMeta(blogSchema.comment, original)
  })

  const deliver = async (message: RealtimeMessage, who: Who): Promise<RealtimeMessage | null> => {
    const verdict = await authorizeChannel(`comments:post:${postId}`, session(who), EVENT, [postComments])
    if (!verdict.ok) throw new Error(`denied: ${verdict.status}`)
    return filterForSubscriber(verdict.definition, message, verdict.ctx)
  }
  /** Drops the message's row context, as leaving the history (or another instance) does. */
  const forgetContext = async (message: RealtimeMessage): Promise<void> => {
    await (await getBroker()).publish('unrelated', 'tick', null)
    expect(localMessageContext(message.id)).toBeUndefined()
  }

  it('marks model messages and keeps the row context while the message is in the history', async () => {
    const comment = await useModel(blogSchema.comment, { db: db() }).create({ postId, authorId: 'ann', body: 'Pending for now' })
    const message = received.at(-1)!
    expect(message.model).toEqual({ table: 'blog_comment', key: 'id', id: comment.id, policy: true })
    expect(localMessageContext(message.id)).toBeDefined()
    await forgetContext(message)
    // The marker never reaches a subscriber.
    expect(await deliver(message, { id: 'ann' })).not.toHaveProperty('model')
  })

  it('still filters a replayed message after its context is gone, from the database', async () => {
    const comments = useModel(blogSchema.comment, { db: db() })
    const comment = await comments.create({ postId, authorId: 'ann', body: 'Pending for now' })
    const created = received.at(-1)!
    await forgetContext(created)
    expect(await deliver(created, {})).toBeNull()
    expect(await deliver(created, { id: 'bob' })).toBeNull()
    expect((await deliver(created, { id: 'ann' }))?.event).toBe('created')
    expect((await deliver(created, MODERATOR))?.event).toBe('created')

    // A message from another instance: a copy with no context here.
    await comments.update(comment.id, { approved: true })
    const approved = JSON.parse(JSON.stringify(received.at(-1)!)) as RealtimeMessage
    await forgetContext(approved)
    expect((await deliver(approved, {}))?.event).toBe('updated')

    // Out of a visitor's view now: an update they get as an id-only delete.
    await comments.update(comment.id, { approved: false })
    const hidden = received.at(-1)!
    await forgetContext(hidden)
    expect(await deliver(hidden, {})).toEqual({ ...hidden, model: undefined, event: 'deleted', data: { id: comment.id } })

    // Deleted: the row can't be checked, so only its id goes out.
    await comments.delete(comment.id)
    const deleted = received.at(-1)!
    await forgetContext(deleted)
    expect(await deliver(deleted, {})).toMatchObject({ event: 'deleted', data: { id: comment.id } })
  })

  it('fails closed for a policy-governed table this process does not know', async () => {
    await useModel(blogSchema.comment, { db: db() }).create({ postId, authorId: 'ann', body: 'Approved?', approved: true })
    const message = received.at(-1)!
    await forgetContext(message)
    expect(await deliver(message, {})).not.toBeNull()
    const unknown: RealtimeMessage = { ...message, model: { ...message.model!, table: 'other_table' } }
    expect(await deliver(unknown, {})).toBeNull()
    expect(await deliver(unknown, MODERATOR)).toBeNull()
    // Published without a policy: nothing to apply.
    expect(await deliver({ ...unknown, model: { ...unknown.model!, policy: false } }, {})).not.toBeNull()
  })

  it('checks once per message for subscribers with the same identity and access', async () => {
    let checks = 0
    defineModelMeta(blogSchema.comment, {
      ...original,
      policy: { ...original.policy, view: () => { checks++; return true } },
    })
    await useModel(blogSchema.comment, { db: db() }).create({ postId, authorId: 'ann', body: 'Count my checks', approved: true })
    const message = received.at(-1)!
    await forgetContext(message)
    await Promise.all([deliver(message, { id: 'bob' }), deliver(message, { id: 'bob' }), deliver(message, { id: 'bob' })])
    expect(checks).toBe(1)
    await deliver(message, { id: 'ann' })
    expect(checks).toBe(2)
  })
})

describe('subscriber connections', () => {
  const channels: ChannelDefinition[] = [
    defineChannel('mod:queue', { authorize: 'blog.change_comment' }),
    defineChannel('news', { authorize: 'public' }),
  ]
  let broker: RealtimeBroker
  beforeEach(() => {
    broker = new RealtimeBroker(new MemoryBackend(), { ...DEFAULT_REALTIME_SETTINGS })
  })
  afterEach(async () => {
    await broker.close()
  })
  const flush = () => new Promise(resolve => setTimeout(resolve, 0))

  const connect = (current: { session: AuthSession | null }, extra: Partial<ConstructorParameters<typeof RealtimeConnection>[1]> = {}) => {
    const sent: RealtimeMessage[] = []
    const revoked: string[] = []
    let overflows = 0
    const connection = new RealtimeConnection(current.session, {
      broker,
      event: EVENT,
      readSession: async () => current.session,
      channels: () => channels,
      send: (message) => { sent.push(message) },
      onRevoked: channel => revoked.push(channel),
      onOverflow: () => { overflows++ },
      ...extra,
    })
    return { connection, sent, revoked, overflows: () => overflows }
  }
  const subscribe = async (connection: RealtimeConnection, name: string): Promise<void> => {
    const verdict = await connection.authorize(name)
    if (!verdict.ok) throw new Error(`denied: ${verdict.status}`)
    connection.subscribe(name, verdict.definition, verdict.ctx)
  }

  it('stops delivering when the session is revoked or loses the permission', async () => {
    const current = { session: session(MODERATOR) }
    const { connection, sent, revoked } = connect(current)
    await subscribe(connection, 'mod:queue')
    await subscribe(connection, 'news')
    await broker.publish('mod:queue', 'one', 1)
    await flush()
    expect(sent.map(m => m.event)).toEqual(['one'])

    // The moderator loses the permission (or is banned, or signs out).
    current.session = session({ id: 'mod', banned: true })
    await connection.revalidate()
    expect(revoked).toEqual(['mod:queue'])
    expect(connection.channels).toEqual(['news'])
    await broker.publish('mod:queue', 'two', 2)
    await broker.publish('news', 'public', 3)
    await flush()
    expect(sent.map(m => m.event)).toEqual(['one', 'public'])
    connection.close()
  })

  it('drops messages already queued for a revoked channel', async () => {
    const current = { session: session(MODERATOR) }
    let release!: () => void
    const gate = new Promise<void>((resolve) => { release = resolve })
    const { connection, sent } = connect(current, { send: async (m) => { await gate; sent.push(m) } })
    await subscribe(connection, 'mod:queue')
    await broker.publish('mod:queue', 'first', 1)
    await broker.publish('mod:queue', 'queued', 2)
    current.session = null
    await connection.revalidate()
    release()
    await flush()
    expect(sent.map(m => m.event)).toEqual(['first'])
    connection.close()
  })

  it('re-checks the session on heartbeats once the interval has passed, and keeps it when the read fails', async () => {
    let now = 0
    const reads = vi.fn(async () => session(MODERATOR))
    const { connection } = connect({ session: session(MODERATOR) }, { readSession: reads, revalidateMs: 60_000, now: () => now })
    await subscribe(connection, 'mod:queue')
    now = 30_000
    await connection.tick()
    expect(reads).not.toHaveBeenCalled()
    now = 61_000
    await connection.tick()
    expect(reads).toHaveBeenCalledTimes(1)
    reads.mockRejectedValueOnce(new Error('database down'))
    now = 130_000
    await connection.tick()
    expect(connection.channels).toEqual(['mod:queue'])
    connection.close()
  })

  it('reads the organization once per re-check, whatever the number of channels', async () => {
    const readOrganization = vi.fn(async () => ({ id: 'org1', role: 'member' }))
    const { connection } = connect({ session: session(MODERATOR) }, { readOrganization })
    await subscribe(connection, 'mod:queue')
    await subscribe(connection, 'news')
    readOrganization.mockClear()
    await connection.revalidate()
    expect(readOrganization).toHaveBeenCalledTimes(1)
    connection.close()
  })

  it('keeps checking the other channels when one authorize rule throws', async () => {
    let failing = false
    let orgRole = 'member'
    const local: ChannelDefinition[] = [
      defineChannel('flaky', {
        authorize: () => {
          if (failing) throw new Error('lookup failed')
          return true
        },
      }),
      defineChannel('team', { authorize: ctx => ctx.organization?.role === 'member' }),
      defineChannel('news', { authorize: 'public' }),
    ]
    const errors: string[] = []
    const { connection, sent, revoked } = connect({ session: session(MODERATOR) }, {
      channels: () => local,
      readOrganization: async () => ({ id: 'org1', role: orgRole }),
      onError: (_error, context) => errors.push(context),
    })
    for (const name of ['flaky', 'team', 'news']) {
      const verdict = await connection.authorize(name)
      if (!verdict.ok) throw new Error(`denied: ${name}`)
      connection.subscribe(name, verdict.definition, verdict.ctx)
    }

    // The first rule fails while the user has also lost the role the second one asks for.
    failing = true
    orgRole = 'guest'
    await connection.revalidate()
    expect(errors).toEqual(['authorize on "flaky"'])
    expect(revoked).toEqual(['team'])
    // The failing channel keeps its previous verdict until the next check.
    expect(connection.channels).toEqual(['flaky', 'news'])
    await broker.publish('flaky', 'still', 1)
    await broker.publish('team', 'gone', 2)
    await flush()
    expect(sent.map(m => m.event)).toEqual(['still'])

    // Next check, the rule answers again.
    failing = false
    await connection.revalidate()
    expect(errors).toHaveLength(1)
    expect(connection.channels).toEqual(['flaky', 'news'])
    connection.close()
  })

  it('changes nothing when the organization cannot be read during a re-check', async () => {
    let down = false
    const errors: string[] = []
    const current = { session: session(MODERATOR) as AuthSession | null }
    const { connection, revoked } = connect(current, {
      readOrganization: async () => {
        if (down) throw new Error('database down')
        return null
      },
      onError: (_error, context) => errors.push(context),
    })
    await subscribe(connection, 'mod:queue')
    down = true
    await connection.revalidate()
    expect(errors).toEqual(['organization re-check'])
    expect(revoked).toEqual([])
    expect(connection.channels).toEqual(['mod:queue'])
    connection.close()
  })

  it('closes a connection whose queue overflows, once', async () => {
    const { connection, sent, overflows } = connect({ session: null }, { maxQueue: 3, send: () => new Promise<void>(() => {}) })
    await subscribe(connection, 'news')
    for (let i = 0; i < 6; i++) await broker.publish('news', `e${i}`, i)
    expect(overflows()).toBe(1)
    expect(connection.queued).toBe(3)
    expect(sent).toEqual([])
    expect(connection.enqueue(async () => {})).toBe(false)
    connection.close()
  })

  it('tells connections to resync, and forgets the replay history, when the backend lost messages', async () => {
    let resync: (() => void) | undefined
    let deliver: ((message: RealtimeMessage) => void) | undefined
    const backend: RealtimeBackend = {
      name: 'memory',
      publish: async (message) => { deliver?.(message) },
      start: async (onMessage, onResync) => {
        deliver = onMessage
        resync = onResync
      },
      close: async () => {},
    }
    const own = new RealtimeBroker(backend, { ...DEFAULT_REALTIME_SETTINGS })
    await own.start()
    const before = await own.publish('news', 'before', 1)
    await own.publish('news', 'after', 2)
    expect(own.since(before.id, new Set(['news']))).toHaveLength(1)
    const resyncs = vi.fn()
    const connection = new RealtimeConnection(null, {
      broker: own,
      event: EVENT,
      readSession: async () => null,
      channels: () => channels,
      send: () => {},
      onRevoked: () => {},
      onOverflow: () => {},
      onResync: resyncs,
    })
    resync?.()
    expect(resyncs).toHaveBeenCalledTimes(1)
    // The history has a gap now: no replay across it.
    expect(own.since(before.id, new Set(['news']))).toBeNull()
    connection.close()
    resync?.()
    expect(resyncs).toHaveBeenCalledTimes(1)
    await own.close()
  })
})

describe('postgres backend start', () => {
  it('does not throw when the database is unreachable, and retries on its own', async () => {
    const { PostgresBackend } = await import('../../server/lib/realtime/postgres')
    const backend = new PostgresBackend({ url: 'postgres://knit:knit@127.0.0.1:1/knit' })
    try {
      await expect(backend.start(() => {})).resolves.toBeUndefined()
      expect((backend as unknown as { retryTimer?: unknown }).retryTimer).toBeDefined()
    }
    finally {
      await backend.close()
    }
  })
})
