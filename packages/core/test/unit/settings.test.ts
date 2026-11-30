import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'pathe'
import { afterEach, describe, expect, it } from 'vitest'
import { appPaths, DEFAULT_SETTINGS, resolveSettings } from '../../kernel/settings'

describe('resolveSettings', () => {
  it('reads the nearest package.json `framework` key, merged over defaults', () => {
    const root = mkdtempSync(join(tmpdir(), 'knit-settings-'))
    writeFileSync(join(root, 'package.json'), JSON.stringify({ framework: { app: 'site' } }))
    mkdirSync(join(root, 'site/app'), { recursive: true })
    const resolved = resolveSettings(join(root, 'site/app'))
    expect(resolved?.root).toBe(root)
    expect(resolved?.settings).toEqual({ ...DEFAULT_SETTINGS, app: 'site' })
  })

  it('falls back to the pnpm workspace root with defaults', () => {
    const root = mkdtempSync(join(tmpdir(), 'knit-settings-'))
    writeFileSync(join(root, 'pnpm-workspace.yaml'), 'packages: []\n')
    writeFileSync(join(root, 'package.json'), '{}')
    expect(resolveSettings(root)?.settings).toEqual(DEFAULT_SETTINGS)
  })
})

describe('appPaths', () => {
  const original = process.env.NUXT_FRAMEWORK_DATA_DIR
  afterEach(() => {
    if (original === undefined) delete process.env.NUXT_FRAMEWORK_DATA_DIR
    else process.env.NUXT_FRAMEWORK_DATA_DIR = original
  })

  it('defaults the data dir to .data/pglite inside the app', () => {
    delete process.env.NUXT_FRAMEWORK_DATA_DIR
    expect(appPaths('/proj/apps/web')).toEqual({
      migrationsDir: '/proj/apps/web/server/database/migrations',
      dataDir: '/proj/apps/web/.data/pglite',
    })
  })

  it('honours NUXT_FRAMEWORK_DATA_DIR relative to the app', () => {
    process.env.NUXT_FRAMEWORK_DATA_DIR = 'tmp/db'
    expect(appPaths('/proj/apps/web').dataDir).toBe('/proj/apps/web/tmp/db')
  })
})
