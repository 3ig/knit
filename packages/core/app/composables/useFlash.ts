import type { KnitFlashClient } from '../plugins/knit-flash'

/**
 * Client access to the messages framework: `useFlash().check()` after a `$fetch` whose handler
 * called `flash(event, …)`, or `useFlash().show({ type, title })` for a local message.
 */
export function useFlash(): KnitFlashClient {
  return useNuxtApp().$knitFlash as KnitFlashClient
}
