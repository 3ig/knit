/**
 * Dev-only middleware for `/__knit/devtools` (mounted by kernel/devtools-module.ts under `nuxt dev`):
 * when the page is loaded by the browser itself or from this origin (Nuxt DevTools frames it), it
 * gets the dev token in an httpOnly, SameSite=Strict cookie. The page's requests to
 * `/api/_knit/dev/*` carry it; script on the page never sees the token.
 */
import { DEVTOOLS_COOKIE, DEVTOOLS_PAGE_PATH } from '../../shared/devtools'

export default defineEventHandler((event) => {
  if (event.method !== 'GET' || event.path.split('?')[0] !== DEVTOOLS_PAGE_PATH) return
  const site = getRequestHeader(event, 'sec-fetch-site')?.toLowerCase()
  if (site !== undefined && site !== 'same-origin' && site !== 'none') return
  const token = String(useRuntimeConfig().knit.devToken ?? '')
  if (!token) return
  setCookie(event, DEVTOOLS_COOKIE, token, { httpOnly: true, sameSite: 'strict', path: '/api/_knit/dev' })
})
