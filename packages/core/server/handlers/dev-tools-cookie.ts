/**
 * Dev-only middleware for `/__knit/devtools` (mounted by kernel/devtools-module.ts under `nuxt dev`):
 * a load of the page gets the page's token in an httpOnly, SameSite=Strict cookie, which its requests
 * to `/api/_knit/dev/*` carry; script on the page never sees it. The token is the page's own
 * (`knit.devToolsToken`): it is not the dev bridge token and is refused as the `x-knit-dev-token` header.
 *
 * The cookie is set only for a navigation or same-origin load that is addressed to a local host
 * name and comes from this machine, or is addressed to a host in `NUXT_KNIT_DEV_ALLOWED_HOSTS`
 * (`devCookieVerdict`). "From this machine" is the address the dev server stamped on the request
 * (kernel/devtools-module.ts), not a header a client can send. The verdict is left in `event.context` so the page can explain a refusal.
 */
import type { H3Event } from 'h3'
import { DEV_PEER_HEADER, DEVTOOLS_ACCESS_CONTEXT, DEVTOOLS_COOKIE, DEVTOOLS_PAGE_PATH } from '../../shared/devtools'
import { devCookieVerdict } from '../lib/dev/overview'

/**
 * The address the request really came from: the dev server's stamp (`DEV_PEER_HEADER`), or this
 * socket's own address when the request did not come through the dev server's proxy. Never
 * `X-Forwarded-For`, which the proxy passes on as the client sent it.
 */
function peerAddress(event: H3Event): string | undefined {
  const stamped = event.node.req.headers[DEV_PEER_HEADER]
  if (typeof stamped === 'string') return stamped
  return event.node.req.socket?.remoteAddress
}

export default defineEventHandler((event) => {
  if (event.method !== 'GET' || event.path.split('?')[0] !== DEVTOOLS_PAGE_PATH) return
  const config = useKnitConfig().knit
  const verdict = devCookieVerdict({
    host: getRequestHeader(event, 'host'),
    remoteAddress: peerAddress(event),
    fetchSite: getRequestHeader(event, 'sec-fetch-site'),
  }, config.dev.allowedHosts)
  event.context[DEVTOOLS_ACCESS_CONTEXT] = verdict
  if (verdict !== 'ok' || !config.devToolsToken) return
  setCookie(event, DEVTOOLS_COOKIE, config.devToolsToken, { httpOnly: true, sameSite: 'strict', path: '/api/_knit/dev' })
})
