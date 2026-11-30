import { checkCsrf, securityHeaders } from '../lib/security'

/**
 * Django SecurityMiddleware + CsrfViewMiddleware + XFrameOptionsMiddleware:
 * security headers on every response, and origin-based CSRF protection for `/api/**`.
 * Configure with `runtimeConfig.knit.security` (NUXT_KNIT_SECURITY_*).
 */
export default defineEventHandler((event) => {
  const settings = useSecuritySettings()
  const url = getPublicRequestURL(event)
  setResponseHeaders(event, securityHeaders(settings, { dev: import.meta.dev, https: url.protocol === 'https:' }))

  // Created up front so the app's SSR plugin can stamp unhead tags with it.
  if (settings.csp) useCspNonce(event)

  if (!settings.csrf) return
  const verdict = checkCsrf(
    {
      method: event.method,
      path: event.path,
      header: name => getRequestHeader(event, name),
      requestOrigin: url.origin,
    },
    { trustedOrigins: trustedRequestOrigins(), exempt: settings.csrfExempt },
  )
  if (!verdict.ok) {
    throw createError({ statusCode: 403, statusMessage: 'CSRF check failed', message: verdict.reason })
  }
})
