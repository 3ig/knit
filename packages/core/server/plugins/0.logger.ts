import { randomUUID } from 'node:crypto'
import { configureLogger, loggerSettingsFrom } from '../lib/logger'

/** Paths that would only add noise to request logs. */
const QUIET = /^\/(?:_nuxt|__nuxt|_ipx|favicon|api\/_nuxt_icon|_i18n)/

/**
 * Logging bootstrap (runs first): configures LogLayer from `runtimeConfig.knit.log`, gives every
 * request a child logger with a request id, and logs one line per request (method, path, status,
 * duration) plus every unhandled 5xx error with its stack.
 */
export default defineNitroPlugin((nitroApp) => {
  const { knit } = useRuntimeConfig()
  const log = configureLogger(loggerSettingsFrom(knit.log, import.meta.dev))
  const logRequests = knit.log.requests !== false && String(knit.log.requests) !== 'false'

  nitroApp.hooks.hook('request', (event) => {
    const requestId = getRequestHeader(event, 'x-request-id') || randomUUID().slice(0, 8)
    event.context.requestId = requestId
    event.context.logger = log.child().withContext({ requestId, method: event.method, path: event.path.split('?')[0] })
    event.context.requestStart = performance.now()
  })

  nitroApp.hooks.hook('afterResponse', (event) => {
    if (!logRequests || QUIET.test(event.path)) return
    const status = getResponseStatus(event)
    const ms = Math.round(performance.now() - (event.context.requestStart ?? performance.now()))
    const logger = event.context.logger ?? log
    const line = logger.withMetadata({ status, ms })
    const message = `${event.method} ${event.path} ${status} ${ms}ms`
    if (status >= 500) line.error(message)
    else if (status >= 400) line.warn(message)
    else line.info(message)
  })

  nitroApp.hooks.hook('error', (error, { event }) => {
    const status = (error as { statusCode?: number }).statusCode ?? 500
    if (status < 500) return
    ;(event?.context.logger ?? log).withError(error).error(`Unhandled error: ${error.message}`)
  })
})

declare module 'h3' {
  interface H3EventContext {
    requestStart?: number
  }
}
