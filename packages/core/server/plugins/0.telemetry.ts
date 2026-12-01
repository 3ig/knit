import type { H3Event } from 'h3'
import { errorReference, getErrorCode } from '../../shared/errors'
import { setTelemetryParent, setupTelemetry, shutdownTelemetry, startSpan, type OpenSpan } from '../lib/telemetry'

/**
 * OpenTelemetry (`NUXT_KNIT_TELEMETRY_ENABLED=true`, docs/observability.md): one span per request,
 * the parent of the query, task, mail, cache and realtime spans made while it runs. Log lines get
 * the trace and span ids next to the request id. Off by default; then this plugin does nothing.
 */
export default defineNitroPlugin((nitroApp) => {
  const { knit } = useKnitConfig()
  if (!knit.telemetry.enabled) return
  const log = useLogger('telemetry')
  setupTelemetry({ serviceName: knit.telemetry.serviceName })
    .then(() => log.info('OpenTelemetry tracing is on.'))
    .catch((error: unknown) => {
      const code = getErrorCode(error)
      log.withError(error).error(error instanceof Error ? error.message : String(error))
      if (code) log.warn(`See ${errorReference(code)}`)
    })

  // Code reached from Nitro hooks (not from inside the span's own callback) finds the request's span here.
  setTelemetryParent(() => {
    try {
      return useEvent().context.knitSpan?.context
    }
    catch {
      return undefined // outside a request
    }
  })

  nitroApp.hooks.hook('request', (event) => {
    if (event.context.internalRequest) return
    const headers: Record<string, string> = {}
    const traceparent = getRequestHeader(event, 'traceparent')
    const tracestate = getRequestHeader(event, 'tracestate')
    if (traceparent) headers['traceparent'] = traceparent
    if (tracestate) headers['tracestate'] = tracestate
    const path = event.path.split('?')[0]
    const span = startSpan(`${event.method} ${path}`, {
      'http.request.method': event.method,
      'url.path': path,
      'knit.request_id': event.context.requestId as string | undefined,
    }, { headers, kind: 'server' })
    if (!span) return
    event.context.knitSpan = span
    if (event.context.logger) event.context.logger = event.context.logger.withContext({ traceId: span.traceId, spanId: span.spanId })
  })

  const end = (event: H3Event, error?: Error): void => {
    const span = event.context.knitSpan
    if (!span) return
    event.context.knitSpan = undefined
    const status = error ? ((error as { statusCode?: number }).statusCode ?? 500) : getResponseStatus(event)
    span.end({ 'http.response.status_code': status, 'http.route': event.context.matchedRoute?.path }, status >= 500 ? error : undefined)
  }
  nitroApp.hooks.hook('afterResponse', event => end(event))
  nitroApp.hooks.hook('error', (error, { event }) => {
    if (event) end(event, error)
  })
  nitroApp.hooks.hook('close', () => shutdownTelemetry())
})

declare module 'h3' {
  interface H3EventContext {
    /** The request's span, while telemetry is on. */
    knitSpan?: OpenSpan | undefined
  }
}
