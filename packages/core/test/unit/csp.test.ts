import { describe, expect, it } from 'vitest'
import { devtoolsOn } from '../../kernel/devtools'
import { buildCsp, DEVTOOLS_CSP_SOURCES, parseCspDirectives, type CspContext } from '../../server/lib/security'

const NONCE = 'bm9uY2Utbm9uY2Utbm9uY2U='
const base: CspContext = { nonce: NONCE, dev: false, https: true, frameOptions: 'DENY', extra: '' }
const directive = (policy: string, name: string): string[] => parseCspDirectives(policy).get(name) ?? []

/** The production policy as Knit 0.11.0 sent it; it must not change. */
const PRODUCTION = [
  'default-src \'self\'',
  `script-src 'self' 'nonce-${NONCE}'`,
  'style-src \'self\' \'unsafe-inline\'',
  'img-src \'self\' data: blob:',
  'font-src \'self\' data:',
  'connect-src \'self\'',
  'media-src \'self\' blob:',
  'worker-src \'self\' blob:',
  'object-src \'none\'',
  'base-uri \'self\'',
  'form-action \'self\'',
  'frame-ancestors \'none\'',
  'upgrade-insecure-requests',
].join('; ')

describe('Content-Security-Policy', () => {
  it('is unchanged in production, whatever the DevTools setting', () => {
    expect(buildCsp(base)).toBe(PRODUCTION)
    expect(buildCsp({ ...base, devtools: true })).toBe(PRODUCTION)
    expect(buildCsp({ ...base, devtools: false })).toBe(PRODUCTION)
  })

  it('allows what Nuxt DevTools loads in development while DevTools is on', () => {
    const policy = buildCsp({ ...base, dev: true, devtools: true })
    expect(directive(policy, 'connect-src')).toEqual(['\'self\'', 'ws:', 'wss:', 'https://api.iconify.design', 'https://api.simplesvg.com', 'https://api.unisvg.com'])
    expect(directive(policy, 'img-src')).toEqual(['\'self\'', 'data:', 'blob:', 'https:'])
    expect(directive(policy, 'frame-src')).toEqual(['\'self\'', 'https://icones.js.org'])
    for (const [name, sources] of Object.entries(DEVTOOLS_CSP_SOURCES)) expect(directive(policy, name)).toEqual(expect.arrayContaining([...sources]))
    // Nothing else is loosened.
    expect(directive(policy, 'script-src')).toEqual(['\'self\'', `'nonce-${NONCE}'`, '\'unsafe-eval\''])
    expect(directive(policy, 'default-src')).toEqual(['\'self\''])
  })

  it('leaves the DevTools sources out of a dev server without DevTools', () => {
    const policy = buildCsp({ ...base, dev: true, devtools: false })
    expect(policy).not.toContain('iconify')
    expect(directive(policy, 'connect-src')).toEqual(['\'self\'', 'ws:', 'wss:'])
    expect(directive(policy, 'img-src')).toEqual(['\'self\'', 'data:', 'blob:'])
    expect(directive(policy, 'frame-src')).toEqual(['\'self\''])
    expect(buildCsp({ ...base, dev: true })).toBe(policy)
  })

  it('merges cspExtra on top of the DevTools sources without repeating them', () => {
    const policy = buildCsp({ ...base, dev: true, devtools: true, extra: 'connect-src https://api.iconify.design https://api.example.com; img-src https://cdn.example.com' })
    expect(directive(policy, 'connect-src')).toEqual(['\'self\'', 'ws:', 'wss:', 'https://api.iconify.design', 'https://api.simplesvg.com', 'https://api.unisvg.com', 'https://api.example.com'])
    expect(directive(policy, 'img-src')).toEqual(['\'self\'', 'data:', 'blob:', 'https:', 'https://cdn.example.com'])
  })

  it('reads devtools.enabled the way Nuxt does', () => {
    expect(devtoolsOn(undefined)).toBe(true)
    expect(devtoolsOn({})).toBe(true)
    expect(devtoolsOn({ enabled: true })).toBe(true)
    expect(devtoolsOn(true)).toBe(true)
    expect(devtoolsOn({ enabled: false })).toBe(false)
    expect(devtoolsOn(false)).toBe(false)
  })
})
