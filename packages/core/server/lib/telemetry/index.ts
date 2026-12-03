/**
 * OpenTelemetry traces for Knit's own work: requests, database queries, tasks (enqueue and run,
 * linked across the queue), realtime publishes, mail and cache. Off by default, and free when off:
 * `@opentelemetry/api` is an optional peer dependency, imported only by `setupTelemetry()`.
 *
 * When on, Knit uses the tracer provider your project registered, or starts the OpenTelemetry Node
 * SDK with the OTLP exporter configured by the standard `OTEL_*` variables
 * (`OTEL_EXPORTER_OTLP_ENDPOINT`, `OTEL_SERVICE_NAME`, …).
 */
import { knitError } from '../../../shared/errors'

// The OpenTelemetry API, as far as Knit uses it. Structural types instead of imports, because
// @opentelemetry/api is an optional peer: projects without it must still typecheck this file.
type Context = object
interface SpanContextLike { traceId: string, spanId: string, traceFlags: number, isRemote?: boolean }
interface Span {
  spanContext: () => SpanContextLike
  setAttribute: (key: string, value: string | number | boolean) => unknown
  setAttributes: (attributes: Record<string, string | number | boolean>) => unknown
  recordException: (exception: Error | string) => unknown
  setStatus: (status: { code: number, message?: string }) => unknown
  end: () => void
}
interface Tracer {
  startActiveSpan: <T>(name: string, options: { kind: number, attributes: Record<string, string | number | boolean> }, context: Context, fn: (span: Span) => T) => T
  startSpan: (name: string, options: { kind: number, attributes: Record<string, string | number | boolean> }, context: Context) => Span
}
interface Api {
  trace: {
    getTracerProvider: () => unknown
    getTracer: (name: string) => Tracer
    getSpan: (context: Context) => Span | undefined
    setSpan: (context: Context, span: Span) => Context
    setSpanContext: (context: Context, spanContext: SpanContextLike) => Context
  }
  context: { active: () => Context, with: <T>(context: Context, fn: () => T) => T }
  ROOT_CONTEXT: Context
  SpanKind: { SERVER: number, CLIENT: number, PRODUCER: number, CONSUMER: number, INTERNAL: number }
  SpanStatusCode: { ERROR: number }
}

/** Span attributes: plain values only. */
export type SpanAttributes = Record<string, string | number | boolean | undefined>

/** W3C trace context, as stored with a queued task (`traceparent`, `tracestate`). */
export type TraceCarrier = Record<string, string>

interface TelemetryState {
  api?: Api | undefined
  tracer?: Tracer | undefined
  /** The context of the current request, for code that runs outside OpenTelemetry's own context (Nitro hooks). */
  parent?: (() => Context | undefined) | undefined
  shutdown?: (() => Promise<void>) | undefined
}

const KEY = Symbol.for('knit.telemetry')
function state(): TelemetryState {
  const g = globalThis as typeof globalThis & { [KEY]?: TelemetryState }
  return (g[KEY] ??= {})
}

/** Options for `setupTelemetry()`. */
export interface TelemetryOptions {
  /** The service name on every span, unless `OTEL_SERVICE_NAME` is set. */
  serviceName: string
  /**
   * Start the OpenTelemetry Node SDK with the OTLP exporter when no tracer provider is registered yet.
   * @default true
   */
  startSdk?: boolean
}

/**
 * @internal
 * Turns tracing on in this process. Imports `@opentelemetry/api` (and, when nothing registered a
 * tracer provider yet, the Node SDK with the OTLP trace exporter); throws `KNIT_E1005` when they
 * are not installed.
 */
export async function setupTelemetry(options: TelemetryOptions): Promise<void> {
  const s = state()
  if (s.tracer) return
  let api: Api
  try {
    // @ts-ignore: optional peer dependency, absent in most projects
    api = (await import('@opentelemetry/api')) as unknown as Api
  }
  catch (error) {
    throw knitError('KNIT_E1005', 'Telemetry is on (NUXT_KNIT_TELEMETRY_ENABLED), but @opentelemetry/api is not installed. Install them at the workspace root (so every package shares one drizzle-orm): pnpm add -w @opentelemetry/api @opentelemetry/sdk-node @opentelemetry/exporter-trace-otlp-http', { cause: error })
  }
  const provider = api.trace.getTracerProvider() as { getDelegate?: () => object }
  const registered = provider.getDelegate ? provider.getDelegate().constructor.name !== 'NoopTracerProvider' : true
  if (!registered && options.startSdk !== false) {
    try {
      const [{ NodeSDK }, { OTLPTraceExporter }] = await Promise.all([
        // @ts-ignore: optional peer dependency
        import('@opentelemetry/sdk-node') as Promise<{ NodeSDK: new (options: object) => { start: () => void, shutdown: () => Promise<void> } }>,
        // @ts-ignore: optional peer dependency
        import('@opentelemetry/exporter-trace-otlp-http') as Promise<{ OTLPTraceExporter: new () => object }>,
      ])
      const sdk = new NodeSDK({ serviceName: process.env['OTEL_SERVICE_NAME'] || options.serviceName, traceExporter: new OTLPTraceExporter(), instrumentations: [] })
      sdk.start()
      s.shutdown = () => sdk.shutdown()
    }
    catch (error) {
      throw knitError('KNIT_E1005', 'Telemetry is on, but the OpenTelemetry Node SDK could not start. Install @opentelemetry/sdk-node and @opentelemetry/exporter-trace-otlp-http, or register your own tracer provider before Knit starts.', { cause: error })
    }
  }
  s.api = api
  s.tracer = api.trace.getTracer('knit')
}

/** @internal Flushes and stops the SDK Knit started (server shutdown). */
export async function shutdownTelemetry(): Promise<void> {
  const s = state()
  await s.shutdown?.()
  s.tracer = undefined
  s.api = undefined
  s.shutdown = undefined
}

/** Whether `setupTelemetry()` has run in this process. */
export function telemetryEnabled(): boolean {
  return state().tracer !== undefined
}

/**
 * Where to find the current request's context when OpenTelemetry's own context is empty (code
 * reached from Nitro hooks). The server sets it; libraries don't need to.
 * @internal
 */
export function setTelemetryParent(resolve: () => Context | undefined): void {
  state().parent = resolve
}

function activeContext(api: Api): Context {
  const current = api.context.active()
  if (api.trace.getSpan(current)) return current
  return state().parent?.() ?? current
}

/**
 * W3C `traceparent` read and written here rather than through the global propagator, so linking a
 * task to its request doesn't depend on how the SDK was set up.
 */
function extract(api: Api, carrier: TraceCarrier): Context {
  const match = /^00-([\da-f]{32})-([\da-f]{16})-([\da-f]{2})$/.exec(carrier['traceparent'] ?? '')
  if (!match) return api.ROOT_CONTEXT
  return api.trace.setSpanContext(api.ROOT_CONTEXT, { traceId: match[1]!, spanId: match[2]!, traceFlags: Number.parseInt(match[3]!, 16), isRemote: true })
}

function inject(api: Api, context: Context): TraceCarrier | undefined {
  const span = api.trace.getSpan(context)
  if (!span) return undefined
  const { traceId, spanId, traceFlags } = span.spanContext()
  return { traceparent: `00-${traceId}-${spanId}-${traceFlags.toString(16).padStart(2, '0')}` }
}

function clean(attributes: SpanAttributes): Record<string, string | number | boolean> {
  return Object.fromEntries(Object.entries(attributes).filter(([, value]) => value !== undefined)) as Record<string, string | number | boolean>
}

/**
 * Runs `fn` in a span named `name` (a child of the current one), recording an exception and an
 * error status when it throws. Without telemetry, just runs `fn`.
 * @example
 * ```ts
 * import { withSpan } from '@knit-framework/core/telemetry'
 *
 * const report = await withSpan('reports.build', { 'report.kind': 'monthly' }, () => buildReport())
 * ```
 */
export function withSpan<T>(name: string, attributes: SpanAttributes, fn: (span: Span | undefined) => T, options: { parent?: TraceCarrier | undefined, kind?: 'server' | 'client' | 'producer' | 'consumer' | 'internal' } = {}): T {
  const { api, tracer } = state()
  if (!api || !tracer) return fn(undefined)
  const parent = options.parent ? extract(api, options.parent) : activeContext(api)
  const kind = { server: api.SpanKind.SERVER, client: api.SpanKind.CLIENT, producer: api.SpanKind.PRODUCER, consumer: api.SpanKind.CONSUMER, internal: api.SpanKind.INTERNAL }[options.kind ?? 'internal']
  return tracer.startActiveSpan(name, { kind, attributes: clean(attributes) }, parent, (span) => {
    const fail = (error: unknown): never => {
      span.recordException(error instanceof Error ? error : String(error))
      span.setStatus({ code: api.SpanStatusCode.ERROR, message: error instanceof Error ? error.message : String(error) })
      span.end()
      throw error
    }
    try {
      const result = fn(span)
      if (result instanceof Promise) {
        return result.then((value) => {
          span.end()
          return value
        }, fail) as T
      }
      span.end()
      return result
    }
    catch (error) {
      return fail(error)
    }
  })
}

/**
 * A started span that the caller ends (for lifecycles split across hooks, like a request).
 * @internal
 */
export interface OpenSpan {
  /** The OpenTelemetry span. */
  span: Span
  /** A context with this span active, the parent for spans made during it. */
  context: Context
  /** The trace id, for log lines. */
  traceId: string
  /** The span id, for log lines. */
  spanId: string
  /** Ends the span with more attributes, recording `error` when given. */
  end: (attributes?: SpanAttributes, error?: unknown) => void
}

/**
 * Starts a span that `end()` finishes later; the request plugin uses it, since a request starts
 * and ends in different hooks. `headers` (incoming `traceparent`) continue a caller's trace.
 * @internal
 */
export function startSpan(name: string, attributes: SpanAttributes, options: { headers?: TraceCarrier, kind?: 'server' | 'internal' } = {}): OpenSpan | undefined {
  const { api, tracer } = state()
  if (!api || !tracer) return undefined
  const parent = options.headers?.['traceparent'] ? extract(api, options.headers) : activeContext(api)
  const span = tracer.startSpan(name, { kind: options.kind === 'server' ? api.SpanKind.SERVER : api.SpanKind.INTERNAL, attributes: clean(attributes) }, parent)
  const context = api.trace.setSpan(parent, span)
  const { traceId, spanId } = span.spanContext()
  return {
    span,
    context,
    traceId,
    spanId,
    end(more = {}, error) {
      span.setAttributes(clean(more))
      if (error) {
        span.recordException(error instanceof Error ? error : String(error))
        span.setStatus({ code: api.SpanStatusCode.ERROR })
      }
      span.end()
    },
  }
}

/** The current trace context as W3C headers (to store with a queued task), or `undefined`. */
export function currentTraceCarrier(): TraceCarrier | undefined {
  const { api } = state()
  if (!api) return undefined
  return inject(api, activeContext(api))
}

/** The ids of the current span, for log lines. */
export function currentTraceIds(): { traceId: string, spanId: string } | undefined {
  const { api } = state()
  if (!api) return undefined
  const span = api.trace.getSpan(activeContext(api))
  return span ? { traceId: span.spanContext().traceId, spanId: span.spanContext().spanId } : undefined
}

/**
 * Runs `fn` with `context` as the active OpenTelemetry context.
 * @internal
 */
export function runInContext<T>(context: Context | undefined, fn: () => T): T {
  const { api } = state()
  return api && context ? api.context.with(context, fn) : fn()
}
