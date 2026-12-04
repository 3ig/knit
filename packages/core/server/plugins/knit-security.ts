import { buildCsp, effectiveFrameOptions, injectNonce } from '../lib/security'
import { signInCspSources } from '../lib/sign-in'
import { devtoolsEnabled } from '#knit/devtools-enabled'

/**
 * Content-Security-Policy with a per-request nonce.
 * Every `<script>`, `<style>` and script/style `<link>` in the rendered document gets the nonce:
 * Nuxt's entry and payload, the Nuxt UI color-mode script, island/teleport output, the dev badge.
 * The app plugin `knit-csp.server.ts` also stamps unhead tags, so streamed responses (where
 * Nuxt reuses the head's nonce for later chunks) are covered too.
 */
export default defineNitroPlugin((nitroApp) => {
  nitroApp.hooks.hook('render:html', (html, { event }) => {
    const settings = useSecuritySettings()
    if (!settings.csp) return
    const nonce = useCspNonce(event)
    const stamp = (parts: string[]): string[] => parts.map(part => injectNonce(part, nonce))
    html.head = stamp(html.head)
    html.bodyPrepend = stamp(html.bodyPrepend)
    html.body = stamp(html.body)
    html.bodyAppend = stamp(html.bodyAppend)

    const policy = buildCsp({
      nonce,
      dev: import.meta.dev,
      // Nuxt DevTools loads icons and favicons from other hosts (dev only; always false in a build).
      devtools: import.meta.dev && devtoolsEnabled,
      https: isHttpsRequest(event),
      frameOptions: effectiveFrameOptions(settings, import.meta.dev) || 'DENY',
      // Profile pictures of enabled sign-in providers (GitHub, Google, …) load from their hosts.
      extra: [signInCspSources(useKnitConfig()), settings.cspExtra].filter(Boolean).join('; '),
    })
    setResponseHeader(event, settings.cspReportOnly ? 'Content-Security-Policy-Report-Only' : 'Content-Security-Policy', policy)
  })

  nitroApp.hooks.hook('render:html:close', (close, { event }) => {
    if (!event.context.knitCspNonce) return
    const nonce = event.context.knitCspNonce
    close.bodyAppend = close.bodyAppend.map(part => injectNonce(part, nonce))
  })
})
