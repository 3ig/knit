import { randomUUID } from 'node:crypto'
import type { H3Event } from 'h3'
import { configureLogger, loggerSettingsFrom, usePrettyTransport } from '../lib/logger'
import { errorHelp } from '../lib/logger/hints'
import { sanitizeRequestPath } from '../lib/logger/request-path'
import { errorReference } from '../../shared/errors'
import { enableRecent, recordRecent } from '../lib/dev/recent'
import { prettyTransport } from '../lib/logger/pretty'

/** Paths that would only add noise to request logs. */
const QUIET = /^\/(?:_nuxt|__nuxt|_ipx|favicon|api\/_nuxt_icon|_i18n|api\/_knit\/health|api\/_knit\/dev\/overview)/

/**
 * Logging bootstrap (runs first): configures LogLayer from `runtimeConfig.knit.log`, gives every
 * request a child logger with a request id, and logs one line per request (method, path, status,
 * duration) plus every unhandled 5xx error with its stack.
 */
export default defineNitroPlugin((nitroApp) => {
  const { knit } = useKnitConfig()
  usePrettyTransport(prettyTransport)
  // Dev only: keep recent errors, mail and task runs for coding agents (MCP knit_errors, …).
  if (import.meta.dev) enableRecent()
  const log = configureLogger(loggerSettingsFrom(knit.log, import.meta.dev))
  const logRequests = knit.log.requests
  // 0.config.ts has stopped startup for errors; what is left are variables that set nothing.
  for (const problem of useKnitConfigResult().problems) log.withPrefix('[knit:config]').warn(problem.message)

  nitroApp.hooks.hook('request', (event) => {
    const requestId = getRequestHeader(event, 'x-request-id') || randomUUID().slice(0, 8)
    event.context.requestId = requestId
    setResponseHeader(event, 'x-request-id', requestId)
    event.context.logger = log.child().withContext({ requestId, method: event.method, path: sanitizeRequestPath(event.path.split('?')[0] ?? event.path) })
    event.context.requestStart = performance.now()
    // Server-side fetches made while rendering a page ($fetch/useFetch during SSR) run in-process
    // on unenv's request object (marked `__unenv__`). They keep request context but don't get
    // their own request line, so one page view logs one line.
    event.context.internalRequest = '__unenv__' in event.node.req
  })

  /** One line per request: 2xx/3xx info, 4xx warn, 5xx error (with the stack when there is one). */
  function logRequest(event: H3Event, status: number, error?: Error): void {
    if (event.context.requestLogged) return
    event.context.requestLogged = true
    const logger = event.context.logger ?? log
    // Query strings and some path segments carry tokens (password reset, email verification, OAuth codes).
    const path = sanitizeRequestPath(event.path)
    if (error && status >= 500) {
      const { hint, code } = errorHelp(error)
      logger.withError(error).withMetadata({ status, ...(code ? { code } : {}) }).error(`${event.method} ${path} ${status}: ${error.message}`)
      if (hint) logger.warn(`Hint: ${hint}`)
      if (code) logger.warn(`See ${errorReference(code)}`)
      recordRecent('errors', {
        time: new Date().toISOString(),
        status,
        method: event.method,
        path,
        ...(event.context.requestId ? { requestId: event.context.requestId } : {}),
        message: error.message,
        ...(error.stack ? { stack: error.stack } : {}),
        ...(hint ? { hint } : {}),
        ...(code ? { code } : {}),
      })
      return
    }
    if (!logRequests || event.context.internalRequest || QUIET.test(event.path)) return
    const ms = Math.round(performance.now() - (event.context.requestStart ?? performance.now()))
    const line = logger.withMetadata({ status, ms })
    const message = `${event.method} ${path} ${status} ${ms}ms`
    if (status >= 500) line.error(message)
    else if (status >= 400) line.warn(message)
    else line.info(message)
  }

  nitroApp.hooks.hook('afterResponse', (event) => {
    logRequest(event, getResponseStatus(event))
  })

  // h3 doesn't run `afterResponse` when a handler throws, so errors are logged from here.
  nitroApp.hooks.hook('error', (error, { event }) => {
    const status = (error as { statusCode?: number }).statusCode ?? 500
    if (event) logRequest(event, status, error)
    else if (status >= 500) {
      const { hint, code } = errorHelp(error)
      log.withError(error).error(`Unhandled error: ${error.message}`)
      if (hint) log.warn(`Hint: ${hint}`)
      if (code) log.warn(`See ${errorReference(code)}`)
      recordRecent('errors', { time: new Date().toISOString(), status, message: error.message, ...(error.stack ? { stack: error.stack } : {}), ...(hint ? { hint } : {}), ...(code ? { code } : {}) })
    }
  })
})

declare module 'h3' {
  interface H3EventContext {
    requestStart?: number
    internalRequest?: boolean
    requestLogged?: boolean
  }
}
