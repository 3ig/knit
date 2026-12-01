// Builds the documentation site once per docs version and merges the builds into one folder for
// GitHub Pages:
//
//   /knit/        the newest release (the highest vX.Y.Z tag)
//   /knit/next/   this checkout (main): unreleased, with a banner
//   /knit/v0.4/   the newest tag of each older minor, from 0.4 on, with an "older version" banner
//
// Every version is today's apps/site built against that version's docs/, CHANGELOG.md, llms.txt and
// packages/core/package.json (exported from its tag with `git archive`; see KNIT_DOCS_* in
// nuxt.config.ts), then link-checked (scripts/check-links.mjs) with its own base. The latest release and
// next must pass; an older version that fails to build or link-check is skipped with a warning.
//
//   node apps/site/scripts/build-versions.mjs --out <dir> [--base /knit/] [--site https://3ig.github.io/knit]
//                                             [--cache <dir>] [--min 0.4]
//   node apps/site/scripts/build-versions.mjs --cache-key     prints a key naming the older versions (CI cache)
//
// `--cache <dir>` keeps older versions' builds (keyed by tag and base) and reuses them; the latest
// release and next are always rebuilt. Each build gets a `versions.json` listing every published
// version; the switcher reads the root one, so a cached build still lists newer releases.
import { execFileSync, spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const siteDir = fileURLToPath(new URL('..', import.meta.url))
const repoRoot = resolve(siteDir, '../..')

const args = process.argv.slice(2)
/** @param {string} name @param {string} [fallback] */
const option = (name, fallback) => {
  const index = args.indexOf(`--${name}`)
  return index !== -1 && args[index + 1] ? args[index + 1] : fallback
}

const base = (option('base', process.env.NUXT_APP_BASE_URL ?? '/knit/') ?? '/knit/').replace(/\/?$/, '/')
const site = (option('site', process.env.NUXT_PUBLIC_SITE_URL ?? 'https://3ig.github.io/knit') ?? '').replace(/\/$/, '')
const [minMajor = 0, minMinor = 4] = (option('min', '0.4') ?? '0.4').split('.').map(Number)
/** Files a version's site is rendered from. */
const DOC_PATHS = ['docs', 'CHANGELOG.md', 'llms.txt', 'packages/core/package.json']
/** Bump to invalidate every cached build (when the site changes in a way old builds must pick up). */
// Bump when cached builds must be redone with today's site app, e.g. 2: the version banner reads
// the live versions.json (builds made before it named the latest release they knew of).
const CACHE_FORMAT = 2

/** @param {string[]} gitArgs */
const git = gitArgs => execFileSync('git', gitArgs, { cwd: repoRoot, encoding: 'utf8' }).trim()
/** @param {string} message */
const log = message => console.log(`[build-versions] ${message}`)
/** @param {string} message */
const warn = (message) => {
  console.warn(`[build-versions] WARNING: ${message}`)
  // Shown as an annotation on the workflow run.
  if (process.env.GITHUB_ACTIONS) console.log(`::warning title=Docs site::${message}`)
}

/**
 * The release tags, newest first: `vX.Y.Z` only (no pre-releases), from `--min` on.
 * @returns {{ tag: string, version: string, major: number, minor: number, patch: number }[]}
 */
function releaseTags() {
  return git(['tag', '--list', 'v*']).split('\n').flatMap((tag) => {
    const match = /^v(\d+)\.(\d+)\.(\d+)$/.exec(tag.trim())
    if (!match) return []
    const [major, minor, patch] = match.slice(1).map(Number)
    if (major === undefined || minor === undefined || patch === undefined) return []
    if (major < minMajor || (major === minMajor && minor < minMinor)) return []
    return [{ tag: tag.trim(), version: `${major}.${minor}.${patch}`, major, minor, patch }]
  }).sort((a, b) => b.major - a.major || b.minor - a.minor || b.patch - a.patch)
}

/**
 * What to build: the latest release, next, and the newest tag of each older minor.
 * @typedef {{ id: string, label: string, channel: 'latest' | 'next' | 'old', base: string, site: string, ref: string, tag?: string }} Target
 * @returns {Target[]}
 */
function plan() {
  const tags = releaseTags()
  const latest = tags[0]
  /** @type {Target[]} */
  const targets = []
  if (latest) targets.push({ id: 'latest', label: latest.version, channel: 'latest', base, site, ref: latest.tag, tag: latest.tag })
  else warn(`no release tags from v${minMajor}.${minMinor} on: publishing next only, at the root`)
  targets.push(latest
    ? { id: 'next', label: 'next', channel: 'next', base: `${base}next/`, site: `${site}/next`, ref: 'main' }
    : { id: 'next', label: 'next', channel: 'latest', base, site, ref: 'main' })
  const seen = new Set(latest ? [`${latest.major}.${latest.minor}`] : [])
  for (const tag of tags) {
    const minor = `${tag.major}.${tag.minor}`
    if (seen.has(minor)) continue
    seen.add(minor)
    const id = `v${minor}`
    targets.push({ id, label: tag.version, channel: 'old', base: `${base}${id}/`, site: `${site}/${id}`, ref: tag.tag, tag: tag.tag })
  }
  return targets
}

/** @param {Target[]} targets */
const versionList = targets => targets.map(({ id, label, channel, base }) => ({ id, label, channel, base }))

if (args.includes('--cache-key')) {
  // The older versions (the cacheable builds), e.g. `1-v0.4.1-v0.3.2`.
  console.log([CACHE_FORMAT, ...plan().filter(target => target.channel === 'old').map(target => target.tag)].join('-'))
  process.exit(0)
}

const outOption = option('out')
if (!outOption) {
  console.error('Usage: node apps/site/scripts/build-versions.mjs --out <dir> [--base /knit/] [--site <url>] [--cache <dir>]')
  process.exit(1)
}
const out = resolve(outOption)
const cacheDir = option('cache') ? resolve(/** @type {string} */ (option('cache'))) : null
const work = mkdtempSync(join(tmpdir(), 'knit-site-'))

/**
 * Exports a tag's docs into a temporary folder (the layout of a checkout, for KNIT_DOCS_ROOT).
 * @param {string} tag
 */
function exportTag(tag) {
  const dir = join(work, `src-${tag}`)
  mkdirSync(dir, { recursive: true })
  const paths = DOC_PATHS.filter((path) => {
    try {
      git(['cat-file', '-e', `${tag}:${path}`])
      return true
    }
    catch {
      return false
    }
  })
  const archive = execFileSync('git', ['archive', '--format=tar', tag, ...paths], { cwd: repoRoot, maxBuffer: 512 * 1024 * 1024 })
  execFileSync('tar', ['-x', '-C', dir], { input: archive })
  return dir
}

/**
 * Builds one version into `<work>/<id>`; returns the folder, or null when the build or link check failed.
 * @param {Target} target
 * @param {ReturnType<typeof versionList>} versions
 */
function build(target, versions) {
  const docsRoot = target.tag ? exportTag(target.tag) : repoRoot
  log(`building ${target.id} (${target.label}, docs from ${target.tag ?? 'this checkout'}) at ${target.base}`)
  // Nuxt Content keeps a database of the parsed files; another version's files need a fresh one.
  rmSync(join(siteDir, '.data'), { recursive: true, force: true })
  rmSync(join(siteDir, '.output'), { recursive: true, force: true })
  const env = {
    ...process.env,
    NUXT_APP_BASE_URL: target.base,
    NUXT_PUBLIC_SITE_URL: target.site,
    KNIT_DOCS_ROOT: docsRoot,
    KNIT_DOCS_REF: target.ref,
    KNIT_DOCS_CHANNEL: target.channel,
    KNIT_DOCS_LABEL: target.label,
    KNIT_DOCS_LATEST_URL: site,
    KNIT_DOCS_ROOT_BASE: base,
    KNIT_DOCS_VERSIONS: JSON.stringify(versions),
  }
  const generate = spawnSync('pnpm', ['exec', 'nuxt', 'generate'], { cwd: siteDir, env, stdio: 'inherit' })
  if (generate.status !== 0) {
    log(`${target.id}: nuxt generate failed (exit ${generate.status})`)
    return null
  }
  const dest = join(work, target.id)
  cpSync(join(siteDir, '.output/public'), dest, { recursive: true })
  return checkLinks(target, dest) ? dest : null
}

/** @param {Target} target @param {string} dir */
function checkLinks(target, dir) {
  const result = spawnSync(process.execPath, [join(siteDir, 'scripts/check-links.mjs'), '--dir', dir, '--site', target.site], {
    cwd: siteDir,
    env: { ...process.env, NUXT_APP_BASE_URL: target.base },
    stdio: 'inherit',
  })
  if (result.status !== 0) log(`${target.id}: link check failed`)
  return result.status === 0
}

/** @param {Target} target */
const cacheEntry = target => cacheDir && target.tag ? join(cacheDir, `${target.id}-${target.tag}`) : null
/** @param {Target} target */
const cacheStamp = target => JSON.stringify({ format: CACHE_FORMAT, tag: target.tag, base: target.base, site: target.site })

/**
 * An older version: from the cache when it was built for this tag and base, else built (and cached).
 * @param {Target} target
 * @param {ReturnType<typeof versionList>} versions
 */
function buildOld(target, versions) {
  const entry = cacheEntry(target)
  const stamp = entry ? join(entry, '.knit-build.json') : null
  if (entry && stamp && existsSync(stamp) && readFileSync(stamp, 'utf8') === cacheStamp(target)) {
    const dest = join(work, target.id)
    cpSync(join(entry, 'public'), dest, { recursive: true })
    log(`${target.id}: reusing the cached build of ${target.tag}`)
    return dest
  }
  const dir = build(target, versions)
  if (dir && entry && stamp) {
    rmSync(entry, { recursive: true, force: true })
    cpSync(dir, join(entry, 'public'), { recursive: true })
    writeFileSync(stamp, cacheStamp(target))
  }
  return dir
}

try {
  const targets = plan()
  log(`versions: ${targets.map(target => `${target.id}=${target.label}`).join(', ')}`)
  /** @type {Map<string, string>} */
  const built = new Map()
  /** @type {string[]} */
  const skipped = []

  // Older versions first: the ones that fail are left out of the list the latest and next are built with.
  const candidates = versionList(targets)
  for (const target of targets.filter(target => target.channel === 'old')) {
    const dir = buildOld(target, candidates)
    if (dir) built.set(target.id, dir)
    else {
      skipped.push(target.id)
      warn(`skipping ${target.id} (${target.tag}): its docs failed to build or link-check with today's site. The other versions are published without it.`)
    }
  }
  const published = targets.filter(target => target.channel !== 'old' || built.has(target.id))
  const versions = versionList(published)
  for (const target of targets.filter(target => target.channel !== 'old')) {
    const dir = build(target, versions)
    if (!dir) throw new Error(`${target.id} (${target.label}) failed to build or link-check; it must pass`)
    built.set(target.id, dir)
  }

  // Merge: the root version at the top, the others in their folders.
  rmSync(out, { recursive: true, force: true })
  const versionsJson = `${JSON.stringify({ versions }, null, 2)}\n`
  for (const target of published) {
    const dir = /** @type {string} */ (built.get(target.id))
    const dest = join(out, target.base.slice(base.length))
    cpSync(dir, dest, { recursive: true })
    writeFileSync(join(dest, 'versions.json'), versionsJson)
  }
  // GitHub Pages: serve files as they are (folders starting with `_`, like Nuxt's `_nuxt/`, included).
  writeFileSync(join(out, '.nojekyll'), '')
  log(`published ${published.map(target => `${target.base} (${target.label})`).join(', ')} into ${out}`)
  if (skipped.length) warn(`skipped: ${skipped.join(', ')}`)
}
finally {
  rmSync(work, { recursive: true, force: true })
  rmSync(join(siteDir, '.data'), { recursive: true, force: true })
}
