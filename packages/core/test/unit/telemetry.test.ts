import { context, trace } from '@opentelemetry/api'
import { AsyncLocalStorageContextManager } from '@opentelemetry/context-async-hooks'
import { BasicTracerProvider, InMemorySpanExporter, SimpleSpanProcessor } from '@opentelemetry/sdk-trace-base'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { configureTasks, defineTask, enqueue, executeTask, insertTask, registerTask, type QueueDatabase } from '../../server/lib/tasks'
import { createCache } from '../../server/lib/cache'
import { currentTraceCarrier, setupTelemetry, shutdownTelemetry, telemetryEnabled, withSpan } from '../../server/lib/telemetry'
import { createTestDatabase, type TestDatabase } from '../../testing'
import { schema } from './fixtures'
import { createStorage } from 'unstorage'

const exporter = new InMemorySpanExporter()
let t: TestDatabase<typeof schema>

beforeAll(async () => {
  context.setGlobalContextManager(new AsyncLocalStorageContextManager().enable())
  trace.setGlobalTracerProvider(new BasicTracerProvider({ spanProcessors: [new SimpleSpanProcessor(exporter)] }))
  // A provider is registered, so Knit uses it instead of starting the Node SDK.
  await setupTelemetry({ serviceName: 'test' })
  t = await createTestDatabase({ schema })
  configureTasks({ backend: 'immediate', db: () => t.db as unknown as QueueDatabase, maxAttempts: 1, retryDelay: 1, log: () => {} })
  registerTask(defineTask({ name: 'test.traced', run: async (_payload, ctx) => {
    await ctx.db.execute('select 1')
    return { ok: true }
  } }))
})
afterAll(async () => {
  await t.close()
  await shutdownTelemetry()
  trace.disable()
  context.disable()
})
beforeEach(() => exporter.reset())

const spans = () => exporter.getFinishedSpans()

describe('telemetry', () => {
  it('uses the registered tracer provider', () => {
    expect(telemetryEnabled()).toBe(true)
  })

  it('nests spans and records failures', async () => {
    await withSpan('outer', {}, () => withSpan('inner', { a: 1 }, async () => 'x'))
    await expect(withSpan('broken', {}, async () => {
      throw new Error('nope')
    })).rejects.toThrow('nope')
    const [inner, outer, broken] = spans()
    expect(inner?.name).toBe('inner')
    expect(inner?.parentSpanContext?.spanId).toBe(outer?.spanContext().spanId)
    expect(inner?.attributes).toMatchObject({ a: 1 })
    expect(broken?.status.code).toBe(2)
    expect(broken?.events.some(e => e.name === 'exception')).toBe(true)
  })

  it('traces queries inside a task run that joins the enqueuing span', async () => {
    await withSpan('request', {}, () => enqueue('test.traced', {} as never))
    const all = spans()
    const request = all.find(s => s.name === 'request')!
    const run = all.find(s => s.name === 'task test.traced')!
    const query = all.find(s => s.name === 'db SELECT')!
    expect(run.spanContext().traceId).toBe(request.spanContext().traceId)
    expect(query.spanContext().traceId).toBe(request.spanContext().traceId)
    expect(query.attributes['db.query.text']).toBe('select 1')
  })

  it('a queued task carries the trace context and continues it when it runs', async () => {
    const carrier = await withSpan('request', {}, () => currentTraceCarrier())
    expect(carrier?.traceparent).toMatch(/^00-[\da-f]{32}-[\da-f]{16}-0[01]$/)
    const row = await insertTask(t.db as unknown as QueueDatabase, { name: 'test.traced', payload: {}, maxAttempts: 1, traceContext: carrier })
    expect(row.traceContext).toEqual(carrier)
    exporter.reset()
    const { getTask } = await import('../../server/lib/tasks')
    await executeTask(getTask('test.traced')!, {}, { id: row.id, attempt: 1, traceContext: row.traceContext })
    const run = spans().find(s => s.name === 'task test.traced')!
    expect(run.spanContext().traceId).toBe(carrier!.traceparent!.split('-')[1])
  })

  it('marks cache hits and misses', async () => {
    const cache = createCache(createStorage(), 0)
    await cache.getOrSet('k', () => 1)
    await cache.getOrSet('k', () => 2)
    expect(spans().filter(s => s.name === 'cache.get_or_set').map(s => s.attributes['knit.cache.hit'])).toEqual([false, true])
  })
})
