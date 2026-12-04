import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { appendSetCookies } from '../../shared/ssr-cookies'

function nodeEvent(initial?: string | string[], headersSent = false) {
  const headers: Record<string, unknown> = initial ? { 'set-cookie': initial } : {}
  return { node: { res: { headersSent, getHeader: (n: string) => headers[n], setHeader: (n: string, v: string[]) => { headers[n] = v } } }, headers }
}

describe('appendSetCookies', () => {
  it('adds cookies to an h3 v1 event, skipping names already set', () => {
    const event = nodeEvent('a=1; Path=/')
    appendSetCookies(event, ['a=2; Path=/', 'b=3; Path=/'])
    expect(event.headers['set-cookie']).toEqual(['a=1; Path=/', 'b=3; Path=/'])
  })

  it('writes nothing once the headers are sent', () => {
    const event = nodeEvent(undefined, true)
    appendSetCookies(event, ['b=3'])
    expect(event.headers['set-cookie']).toBeUndefined()
  })

  it('works with a web event (event.res.headers) too', () => {
    const headers = new Headers([['set-cookie', 'a=1']])
    appendSetCookies({ res: { headers } }, ['a=2', 'b=3'])
    expect(headers.getSetCookie()).toEqual(['a=1', 'b=3'])
  })

  it('does not throw on an event without a response', () => {
    expect(() => appendSetCookies({}, ['a=1'])).not.toThrow()
  })
})

describe('app code', () => {
  // Knit's package has no `h3` dependency: in an installed app a bare `h3` import from app code can
  // resolve to another major version than the server's. Type-only imports are fine.
  it('imports nothing from h3 at runtime', () => {
    const root = fileURLToPath(new URL('../../app', import.meta.url))
    const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => {
      const path = join(dir, f)
      return statSync(path).isDirectory() ? files(path) : /\.(ts|vue)$/.test(f) ? [path] : []
    })
    const offenders = files(root).filter(f => /^\s*import\s+(?!type\b)[^'"]*from\s+['"]h3['"]/m.test(readFileSync(f, 'utf8')))
    expect(offenders).toEqual([])
  })
})
