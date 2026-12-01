import { readFileSync } from 'node:fs'
import { join } from 'pathe'
import { describe, expect, it } from 'vitest'
import { codemodSkips, compareVersions, COMPARED_TEMPLATE_FILES, OWNED_TEMPLATE_FILES, runCodemods, stepsBetween, UPGRADE_STEPS } from '../../src/upgrades'

const repo = join(import.meta.dirname, '../../../..')

describe('upgrade steps', () => {
  it('picks the steps after the installed version, up to the target', () => {
    expect(compareVersions('0.10.0', '0.9.3')).toBeGreaterThan(0)
    expect(compareVersions('0.5.0', '0.5.0-beta.1')).toBe(0)
    expect(stepsBetween('0.3.2', '0.5.0').map(s => s.version)).toEqual(['0.4.0', '0.5.0'])
    expect(stepsBetween('0.4.1', '0.5.0').map(s => s.version)).toEqual(['0.5.0'])
    expect(stepsBetween('0.5.0', '0.5.0')).toEqual([])
  })

  it('has a step for every release whose CHANGELOG entry has an upgrade note (0.4 and later)', () => {
    const changelog = readFileSync(join(repo, 'CHANGELOG.md'), 'utf8')
    const sections = changelog.split(/^## \[/m).slice(1)
    const needing = sections.flatMap((section) => {
      const version = /^(\d+\.\d+\.\d+)\]/.exec(section)?.[1]
      return version && compareVersions(version, '0.4.0') >= 0 && /Upgrade note/.test(section) ? [version] : []
    })
    const covered = new Set(UPGRADE_STEPS.map(s => s.version))
    // 0.4.1 republished 0.4.0's changes; its notes live in the 0.4.0 step.
    expect(needing.filter(v => !covered.has(v) && v !== '0.4.1')).toEqual([])
  })
})

describe('0.4 codemods', () => {
  const files = new Map([
    ['layers/blog/server/api/posts.get.ts', 'import { thing } from \'#framework/schema\'\nconst db: Framework.Database = useDB()\nconst dir = useRuntimeConfig().framework.dataDir\n'],
    ['apps/web/.env', 'NUXT_FRAMEWORK_DATA_DIR=.data/pglite\nFRAMEWORK_SUPERUSER_PASSWORD=x\n'],
    ['docker/Dockerfile', 'HEALTHCHECK CMD node -e "fetch(\'http://localhost:3000/api/_framework/health\')"\n'],
    ['.gitignore', 'node_modules\napps/web/.framework/\n'],
    ['README.md', 'Run `pnpm manage createsuperuser --noinput --email a@b.c`. The framework is great.\n'],
    ['package.json', '{\n  "name": "x",\n  "framework": { "app": "apps/web" }\n}\n'],
    ['apps/web/server/database/migrations/0001_x.sql', '-- NUXT_FRAMEWORK_DATA_DIR stays in history\n'],
    ['node_modules/a/index.js', 'import "#framework/x"'],
  ])

  it('renames every pre-0.4 name, and nothing else', () => {
    const { changed, applied } = runCodemods(stepsBetween('0.3.2', '0.4.0'), files)
    expect(changed.get('layers/blog/server/api/posts.get.ts')).toBe('import { thing } from \'#knit/schema\'\nconst db: Knit.Database = useDB()\nconst dir = useRuntimeConfig().knit.dataDir\n')
    expect(changed.get('apps/web/.env')).toBe('NUXT_KNIT_DATA_DIR=.data/pglite\nKNIT_SUPERUSER_PASSWORD=x\n')
    expect(changed.get('docker/Dockerfile')).toContain('/api/_knit/health')
    expect(changed.get('.gitignore')).toBe('node_modules\napps/web/.knit/\n')
    expect(changed.get('README.md')).toBe('Run `pnpm manage createsuperuser --no-input --email a@b.c`. The framework is great.\n')
    expect(JSON.parse(changed.get('package.json')!)).toEqual({ name: 'x', knit: { app: 'apps/web' } })
    expect(changed.has('apps/web/server/database/migrations/0001_x.sql')).toBe(false)
    expect(changed.has('node_modules/a/index.js')).toBe(false)
    expect(applied.length).toBeGreaterThanOrEqual(8)
  })

  it('is safe to run twice', () => {
    const first = runCodemods(stepsBetween('0.3.2', '0.4.0'), files)
    const after = new Map([...files, ...first.changed])
    expect(runCodemods(stepsBetween('0.3.2', '0.4.0'), after).changed.size).toBe(0)
  })

  it('never touches dependencies, build output, migrations or history', () => {
    expect(codemodSkips('node_modules/x/y.ts')).toBe(true)
    expect(codemodSkips('apps/web/.nuxt/types.d.ts')).toBe(true)
    expect(codemodSkips('apps/web/server/database/migrations/0000_init.sql')).toBe(true)
    expect(codemodSkips('CHANGELOG.md')).toBe(true)
    expect(codemodSkips('layers/blog/server/database/schema.ts')).toBe(false)
  })
})

describe('template files', () => {
  it('replaces only files Knit owns, and only compares the ones people edit', () => {
    for (const path of ['.claude/skills/knit-add-model/SKILL.md', 'llms.txt', 'CLAUDE.md', '.mcp.json', '.cursor/mcp.json']) expect(OWNED_TEMPLATE_FILES.test(path), path).toBe(true)
    for (const path of ['AGENTS.md', '.github/workflows/ci.yml', 'docker/Dockerfile', 'eslint.config.mjs']) {
      expect(OWNED_TEMPLATE_FILES.test(path), path).toBe(false)
      expect(COMPARED_TEMPLATE_FILES.test(path), path).toBe(true)
    }
    expect(OWNED_TEMPLATE_FILES.test('apps/web/nuxt.config.ts')).toBe(false)
    expect(COMPARED_TEMPLATE_FILES.test('apps/web/nuxt.config.ts')).toBe(false)
  })
})
