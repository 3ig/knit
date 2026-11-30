import type { H3Event } from 'h3'
import { FLASH_COOKIE, FLASH_MAX_AGE, parseFlashMessages, type FlashMessage } from '../../shared/flash'

/**
 * Queues a one-time message for the user (Django `messages.add_message`). It is stored in a
 * cookie and shown as a Nuxt UI toast on the next page load (or client navigation), then cleared:
 *
 * ```ts
 * flash(event, { type: 'success', title: 'Post published', description: post.title })
 * ```
 */
export function flash(event: H3Event, message: FlashMessage): void {
  const queued = event.context.knitFlash ?? parseFlashMessages(getCookie(event, FLASH_COOKIE))
  queued.push(...parseFlashMessages([message]))
  event.context.knitFlash = queued
  setCookie(event, FLASH_COOKIE, JSON.stringify(parseFlashMessages(queued)), {
    path: '/',
    sameSite: 'lax',
    // The client reads and clears it after showing the toasts; it never holds secrets.
    httpOnly: false,
    secure: isHttpsRequest(event),
    maxAge: FLASH_MAX_AGE,
  })
}

declare module 'h3' {
  interface H3EventContext {
    knitFlash?: FlashMessage[]
  }
}
