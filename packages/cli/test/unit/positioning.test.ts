import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'pathe'
import { describe, expect, it } from 'vitest'

/**
 * Knit is described on its own terms. One guide (docs/coming-from-django.md) maps Django concepts
 * for people who come from it; nothing else explains Knit by analogy. This test keeps it that way.
 */
const root = join(import.meta.dirname, '../../../..')
const SKIP_DIRS = new Set(['node_modules', '.git', '.nuxt', '.output', '.data', '.knit', 'dist', 'template', 'worktrees', 'screenshots'])
const TEXT = /\.(ts|mts|mjs|js|vue|md|json|ya?ml|txt|css|html|example)$|(^|\/)(Dockerfile|\.env\.example)$/

/** Files and lines where the word may appear. */
const ALLOWED_FILES = new Set([
  'docs/coming-from-django.md', // the one mapping guide
  'CHANGELOG.md', // released history
  'packages/cli/test/unit/positioning.test.ts', // this file
])
const ALLOWED_LINE = /coming-from-django|0001_django_parity/ // links to the guide; an old migration's name

function* walk(dir: string): Generator<string> {
  for (const entry of readdirSync(dir)) {
    if (SKIP_DIRS.has(entry)) continue
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) yield* walk(full)
    else if (TEXT.test(full)) yield full
  }
}

describe('positioning', () => {
  it('mentions Django only in the "Coming from Django" guide', () => {
    const hits: string[] = []
    for (const file of walk(root)) {
      const rel = relative(root, file)
      if (ALLOWED_FILES.has(rel) || rel.startsWith('packages/core/docs/') || rel === 'pnpm-lock.yaml') continue
      readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
        if (/django/i.test(line) && !ALLOWED_LINE.test(line)) hits.push(`${rel}:${i + 1}: ${line.trim().slice(0, 100)}`)
      })
    }
    expect(hits, 'Describe the feature directly; put Django mappings in docs/coming-from-django.md').toEqual([])
  })
})
