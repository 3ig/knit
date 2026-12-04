/** The response side of an SSR request event: h3 v1's (`event.node.res`) or a web one (`event.res.headers`). */
export interface SsrResponseEvent {
  node?: { res?: { headersSent?: boolean, getHeader: (name: string) => unknown, setHeader: (name: string, value: string[]) => unknown } }
  res?: { headers?: Headers }
}

/**
 * Adds `Set-Cookie` headers to the SSR response, skipping cookies whose name was already set
 * (a server middleware of the same request may have set them).
 *
 * Writes to the event itself instead of calling `h3`'s helpers: Knit's app code has no `h3`
 * dependency, and in an installed app a bare `h3` import can resolve to a different major version
 * than the server's (h3 v2's `appendResponseHeader` expects `event.res.headers`, which an h3 v1
 * event lacks: "Cannot read properties of undefined (reading 'append')").
 * @internal
 */
export function appendSetCookies(event: SsrResponseEvent, cookies: readonly string[]): void {
  if (!cookies.length) return
  const name = (cookie: string) => cookie.split('=')[0]!.trim()
  const res = event.node?.res
  if (res) {
    if (res.headersSent) return
    const current = [res.getHeader('set-cookie') ?? []].flat().map(String)
    const sent = new Set(current.map(name))
    const added = cookies.filter(c => !sent.has(name(c)))
    if (added.length) res.setHeader('set-cookie', [...current, ...added])
    return
  }
  const headers = event.res?.headers
  if (!headers) return
  const sent = new Set(headers.getSetCookie().map(name))
  for (const cookie of cookies) if (!sent.has(name(cookie))) headers.append('set-cookie', cookie)
}
