import { securityHeaders } from '../lib/security'

/**
 * Security middleware: security headers on every response, and origin-based CSRF protection for `/api/**`
 * (`defineEndpoint()` routes mounted elsewhere are checked when they run: server/plugins/knit-endpoints.ts).
 * Configure with `runtimeConfig.knit.security` (NUXT_KNIT_SECURITY_*).
 */
export default defineEventHandler((event) => {
  const settings = useSecuritySettings()
  const url = getPublicRequestURL(event)
  setResponseHeaders(event, securityHeaders(settings, { dev: import.meta.dev, https: url.protocol === 'https:' }))

  // Created up front so the app's SSR plugin can stamp unhead tags with it.
  if (settings.csp) useCspNonce(event)

  assertCsrf(event)
})
