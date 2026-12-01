// The GitHub release notes for a version, from its CHANGELOG.md section: the section's lead
// paragraph, how to install or upgrade, its upgrade notes, every entry, and a link to the changelog.
//   node scripts/release-notes.mjs 0.7.0 > notes.md
// Exits 1 when CHANGELOG.md has no section for the version, or the section is empty. The Release
// workflow runs it before publishing, so a release can't ship without its notes.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const REPO = 'https://github.com/3ig/knit'

/**
 * @typedef {{ version: string, heading: string, body: string, published: boolean }} ChangelogSection
 */

/**
 * The CHANGELOG's released sections, newest first.
 * @param {string} changelog
 * @returns {ChangelogSection[]}
 */
export function changelogSections(changelog) {
  const sections = []
  const headings = [...changelog.matchAll(/^## \[(\d+\.\d+\.\d+[^\]]*)\](.*)$/gm)]
  for (const [i, match] of headings.entries()) {
    const start = (match.index ?? 0) + match[0].length
    const next = headings[i + 1]?.index ?? changelog.search(/^\[Unreleased\]:/m)
    const body = changelog.slice(start, next === -1 ? undefined : next).trim()
    sections.push({ version: match[1] ?? '', heading: match[0].slice(3), body, published: !/not published/i.test(match[2] ?? '') })
  }
  return sections
}

/** GitHub's anchor for a heading: `[0.7.0] - 2026-12-01` → `070---2026-12-01`. */
export const anchorOf = heading => heading.toLowerCase().replace(/[^\w\s-]/g, '').trim().replace(/\s/g, '-')

/**
 * The release notes for `version`.
 * @param {string} changelog
 * @param {string} version
 */
export function releaseNotes(changelog, version) {
  const sections = changelogSections(changelog)
  const index = sections.findIndex(section => section.version === version)
  const section = sections[index]
  if (!section) throw new Error(`CHANGELOG.md has no section for ${version}: add "## [${version}] - <date>" with its entries.`)
  if (!/^- /m.test(section.body)) throw new Error(`CHANGELOG.md's section for ${version} has no entries.`)
  // The version a project is upgrading from: the previous release that reached npm.
  const previous = sections.slice(index + 1).find(s => s.published)?.version
  const firstSubheading = section.body.search(/^### /m)
  const lead = (firstSubheading === -1 ? '' : section.body.slice(0, firstSubheading)).trim()
  const entries = (firstSubheading === -1 ? section.body : section.body.slice(firstSubheading)).trim()
  // Links in the changelog are relative to the repository (`docs/auth.md`); on GitHub's release page they need the full URL.
  const absolute = text => text.replace(/\]\((?!https?:|#)([^)]+)\)/g, (_, path) => `](${REPO}/blob/v${version}/${path})`)
  // Upgrade notes go first, under their own heading, instead of among the other changes.
  const upgradeNote = /^- \*\*Upgrade note:\*\* ?(.*)$/gm
  const upgradeNotes = [...entries.matchAll(upgradeNote)].map(m => `- ${m[1] ?? ''}`)
  const rest = entries.replace(upgradeNote, '').replace(/^### \w+\n+(?=### |$(?![\s\S]))/gm, '').replace(/\n{3,}/g, '\n\n').trim()

  return [
    lead,
    [
      '```bash',
      'pnpm create knit my-app               # new project',
      '',
      '# existing project:',
      'pnpm up -r "@knit-framework/*" --latest',
      ...(previous ? [`pnpm manage upgrade --from ${previous}   # the version you were on`] : ['pnpm manage upgrade']),
      '```',
    ].join('\n'),
    upgradeNotes.length ? `**Upgrading${previous ? ` from ${previous}` : ''}:**\n\n${upgradeNotes.join('\n')}` : '',
    rest,
    `Full list: [CHANGELOG](${REPO}/blob/main/CHANGELOG.md#${anchorOf(section.heading)})`,
  ].filter(Boolean).map(absolute).join('\n\n').concat('\n')
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const version = (process.argv[2] ?? '').replace(/^v/, '')
  if (!/^\d+\.\d+\.\d+/.test(version)) {
    console.error('Usage: node scripts/release-notes.mjs <version>')
    process.exit(1)
  }
  try {
    process.stdout.write(releaseNotes(readFileSync(new URL('../CHANGELOG.md', import.meta.url), 'utf8'), version))
  }
  catch (error) {
    console.error((/** @type {Error} */ (error)).message)
    process.exit(1)
  }
}
