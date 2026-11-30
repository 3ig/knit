import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'pathe'
import { describe, expect, it } from 'vitest'
import { discoverSpaRoutes, pageFileToRoutePattern } from '../../kernel/rendering'

describe('pageFileToRoutePattern', () => {
  it.each([
    ['index.vue', '/'],
    ['dashboard.vue', '/dashboard'],
    ['dashboard/index.vue', '/dashboard'],
    ['blog/[slug].vue', '/blog/*'],
    ['users/[id]/edit.vue', '/users/*/edit'],
    ['docs/[...path].vue', '/docs/**'],
    ['[[lang]]/about.vue', '/*/about'],
    ['(marketing)/pricing.vue', '/pricing'],
    ['reports/user-[id].vue', '/reports/*'],
  ])('%s → %s', (file, pattern) => {
    expect(pageFileToRoutePattern(file)).toBe(pattern)
  })
})

describe('discoverSpaRoutes', () => {
  function layer(root: string, name: string, files: string[], knit?: { spa?: boolean }) {
    const dir = join(root, name)
    for (const f of files) {
      const path = join(dir, 'app/pages', f)
      mkdirSync(dirname(path), { recursive: true })
      writeFileSync(path, '<template><div /></template>\n')
    }
    return { cwd: dir, config: { rootDir: dir, knit } }
  }

  it('collects route patterns only for layers with knit.spa', () => {
    const root = mkdtempSync(join(tmpdir(), 'knit-spa-'))
    const spa = layer(root, 'dash', ['dashboard.vue', 'dashboard/[id].vue', 'reports/index.vue'], { spa: true })
    const ssr = layer(root, 'blog', ['blog/index.vue'])
    expect(discoverSpaRoutes([ssr, spa])).toEqual([{
      layer: 'dash',
      patterns: ['/dashboard', '/dashboard/*', '/dashboard/**', '/dashboard/*/**', '/reports', '/reports/**'],
    }])
  })

  it('handles a SPA layer without pages', () => {
    const root = mkdtempSync(join(tmpdir(), 'knit-spa-'))
    expect(discoverSpaRoutes([layer(root, 'empty', [], { spa: true })])).toEqual([{ layer: 'empty', patterns: [] }])
  })
})
