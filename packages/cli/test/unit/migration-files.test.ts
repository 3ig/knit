import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'pathe'
import { beforeEach, describe, expect, it } from 'vitest'
import { latestMigration, matchesMigration, removeLatestMigration } from '../../src/migration-files'

const source = join(import.meta.dirname, '../../../../apps/web/server/database/migrations')
let dir: string

beforeEach(() => {
  dir = join(mkdtempSync(join(tmpdir(), 'knit-migrations-')), 'migrations')
  cpSync(source, dir, { recursive: true })
})

describe('removeLatestMigration', () => {
  it('deletes the newest SQL, snapshot and journal entry', () => {
    const latest = latestMigration(dir)!
    const number = latest.split('_')[0]!
    const { tag, removed } = removeLatestMigration(dir)
    expect(tag).toBe(latest)
    expect(removed).toHaveLength(2)
    expect(existsSync(join(dir, `${latest}.sql`))).toBe(false)
    expect(existsSync(join(dir, 'meta', `${number}_snapshot.json`))).toBe(false)
    expect(latestMigration(dir)).not.toBe(latest)
    // drizzle-kit's formatting is kept, so its next `generate` diff stays clean.
    expect(readFileSync(join(dir, 'meta', '_journal.json'), 'utf8')).toMatch(/^\{\n {2}"version"[\s\S]*\}$/)
  })

  it('refuses to remove anything but the newest migration', () => {
    expect(() => removeLatestMigration(dir, '0000')).toThrow(/Only the newest migration can be removed/)
    expect(readdirSync(dir).filter(f => f.endsWith('.sql')).length).toBeGreaterThan(1)
  })

  it('accepts the newest by full name, number or suffix', () => {
    const latest = latestMigration(dir)!
    expect(matchesMigration(latest, latest)).toBe(true)
    expect(matchesMigration(latest, latest.split('_')[0]!)).toBe(true)
    expect(matchesMigration(latest, latest.split('_').slice(1).join('_'))).toBe(true)
    expect(matchesMigration(latest, 'nope')).toBe(false)
  })
})
