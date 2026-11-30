import type { H3Event } from 'h3'
import { getLogger, type Logger } from '../lib/logger'

/**
 * The app logger (LogLayer). `useLogger()` for app-wide messages, `useLogger('billing')` for a
 * scoped one (`[knit:billing] …`).
 */
export function useLogger(scope?: string): Logger {
  return getLogger(scope)
}

/**
 * The logger for this request: carries `requestId`, `method`, `path` and (once signed in)
 * `userId` on every line, so one request's logs can be followed end to end.
 */
export function useRequestLogger(event: H3Event): Logger {
  return event.context.logger ?? getLogger()
}

declare module 'h3' {
  interface H3EventContext {
    logger?: Logger
    requestId?: string
  }
}
