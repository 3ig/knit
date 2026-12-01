/** Types for `release-notes.mjs` (imported by its unit test). */

/** A released CHANGELOG section. */
export interface ChangelogSection {
  version: string
  heading: string
  body: string
  /** False for a version marked "not published". */
  published: boolean
}

/** The CHANGELOG's released sections, newest first. */
export function changelogSections(changelog: string): ChangelogSection[]

/** GitHub's anchor for a heading: `[0.7.0] - 2026-12-01` → `070---2026-12-01`. */
export function anchorOf(heading: string): string

/** The GitHub release notes for `version`; throws when the CHANGELOG has no entries for it. */
export function releaseNotes(changelog: string, version: string): string
