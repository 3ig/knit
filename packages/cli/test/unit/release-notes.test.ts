import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { anchorOf, changelogSections, releaseNotes } from '../../../../scripts/release-notes.mjs'

const CHANGELOG = `# Changelog

## [Unreleased]

## [1.2.0] - 2027-01-05

Lead paragraph.

### Added

- **A feature.** See [the guide](docs/feature.md#setup) or [the site](https://example.com).

### Changed

- **Upgrade note:** run \`pnpm manage migrate\`.

## [1.1.1] - 2027-01-02 (not published to npm; see 1.2.0)

### Fixed

- Something.

## [1.1.0] - 2027-01-01

### Added

- Older.

[Unreleased]: https://github.com/3ig/knit/compare/v1.2.0...HEAD
`

describe('release notes from the changelog', () => {
  it('reads the released sections, newest first, and knows which reached npm', () => {
    expect(changelogSections(CHANGELOG).map(s => [s.version, s.published])).toEqual([['1.2.0', true], ['1.1.1', false], ['1.1.0', true]])
    expect(anchorOf('[0.7.0] - 2026-12-01')).toBe('070---2026-12-01')
  })

  it('puts the lead, the install commands and the upgrade notes first, then the entries', () => {
    const notes = releaseNotes(CHANGELOG, '1.2.0')
    expect(notes.startsWith('Lead paragraph.\n\n```bash')).toBe(true)
    // Upgrading from the previous version that was published, not the skipped 1.1.1.
    expect(notes).toContain('pnpm manage upgrade --from 1.1.0')
    expect(notes).toContain('**Upgrading from 1.1.0:**\n\n- run `pnpm manage migrate`.')
    expect(notes).not.toContain('**Upgrade note:**')
    // A section left empty by moving its upgrade note is dropped.
    expect(notes).not.toContain('### Changed')
    expect(notes).toContain('### Added')
    expect(notes).toContain('[the guide](https://github.com/3ig/knit/blob/v1.2.0/docs/feature.md#setup)')
    expect(notes).toContain('[the site](https://example.com)')
    expect(notes.trimEnd().endsWith('(https://github.com/3ig/knit/blob/main/CHANGELOG.md#120---2027-01-05)')).toBe(true)
  })

  it('refuses a version without a section', () => {
    expect(() => releaseNotes(CHANGELOG, '9.9.9')).toThrow(/no section for 9\.9\.9/)
  })

  it('has notes for the current release in the real changelog', () => {
    const version = (JSON.parse(readFileSync(new URL('../../../../packages/core/package.json', import.meta.url), 'utf8')) as { version: string }).version
    expect(releaseNotes(readFileSync(new URL('../../../../CHANGELOG.md', import.meta.url), 'utf8'), version)).toContain('### ')
  })
})
