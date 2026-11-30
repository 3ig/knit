/**
 * Messages framework (Django `django.contrib.messages`) contract: `flash(event, …)` on the server
 * stores messages in a cookie; the client plugin shows them as toasts on the next page and clears it.
 */

export type FlashType = 'success' | 'info' | 'warning' | 'error'

export interface FlashMessage {
  type: FlashType
  title: string
  description?: string
}

export const FLASH_COOKIE = 'knit_flash'
/** Messages expire (in seconds) if they are never displayed. */
export const FLASH_MAX_AGE = 300
const MAX_MESSAGES = 10

const TYPES: readonly FlashType[] = ['success', 'info', 'warning', 'error']

/** Validates whatever came out of the cookie and drops anything malformed. */
export function parseFlashMessages(value: unknown): FlashMessage[] {
  let input = value
  if (typeof input === 'string') {
    try {
      input = JSON.parse(input)
    }
    catch {
      return []
    }
  }
  if (!Array.isArray(input)) return []
  const out: FlashMessage[] = []
  for (const item of input) {
    if (!item || typeof item !== 'object') continue
    const { type, title, description } = item as Record<string, unknown>
    if (typeof title !== 'string' || !TYPES.includes(type as FlashType)) continue
    out.push({
      type: type as FlashType,
      title: title.slice(0, 200),
      ...(typeof description === 'string' ? { description: description.slice(0, 1000) } : {}),
    })
  }
  return out.slice(-MAX_MESSAGES)
}

/** Nuxt UI toast colour and icon for each message type. */
export const FLASH_STYLE: Record<FlashType, { color: 'success' | 'info' | 'warning' | 'error', icon: string }> = {
  success: { color: 'success', icon: 'i-lucide-circle-check' },
  info: { color: 'info', icon: 'i-lucide-info' },
  warning: { color: 'warning', icon: 'i-lucide-triangle-alert' },
  error: { color: 'error', icon: 'i-lucide-circle-x' },
}
