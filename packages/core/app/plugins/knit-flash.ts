import { FLASH_COOKIE, FLASH_STYLE, parseFlashMessages, type FlashMessage } from '../../shared/flash'

export interface KnitFlashClient {
  /** Re-reads the cookie and shows pending messages now (e.g. after a `$fetch` that called `flash()`). */
  check: () => void
  /** Shows a message right away, client-side. */
  show: (message: FlashMessage) => void
}

/**
 * Messages framework, client side: messages queued with `flash(event, …)` are read from the
 * cookie (during SSR, or after each client navigation), shown as Nuxt UI toasts and cleared.
 */
export default defineNuxtPlugin((nuxtApp) => {
  const cookie = useCookie<unknown>(FLASH_COOKIE, { path: '/', sameSite: 'lax', default: () => null })
  const pending = useState<FlashMessage[]>('knit:flash', () => [])

  const take = (): void => {
    const messages = parseFlashMessages(cookie.value)
    if (cookie.value !== null && cookie.value !== undefined) cookie.value = null
    if (messages.length) pending.value = [...pending.value, ...messages]
  }

  // SSR: move the messages into the payload and clear the cookie in the same response.
  take()
  if (import.meta.server) {
    const knitFlash: KnitFlashClient = { check: () => {}, show: message => void pending.value.push(message) }
    return { provide: { knitFlash } }
  }

  const toast = useToast()
  const flush = (): void => {
    for (const message of pending.value) {
      toast.add({ title: message.title, ...(message.description !== undefined ? { description: message.description } : {}), ...FLASH_STYLE[message.type] })
    }
    pending.value = []
  }
  const check = (): void => {
    refreshCookie(FLASH_COOKIE)
    take()
    flush()
  }

  onNuxtReady(flush)
  nuxtApp.hook('page:finish', check)

  const knitFlash: KnitFlashClient = {
    check,
    show: (message) => {
      pending.value = [...pending.value, message]
      flush()
    },
  }
  return { provide: { knitFlash } }
})
