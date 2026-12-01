// Checks the generated site (.output/public) for broken internal links, anchors, images and assets.
//
//   NUXT_APP_BASE_URL=/knit/ node scripts/check-links.mjs [--dir .output/public] [--site https://3ig.github.io/knit]
//
// `--dir` is relative to apps/site, or absolute. scripts/build-versions.mjs runs it once per docs version.
//
// Every root-relative URL must start with the base path and resolve to a generated file (the way a
// static host resolves it: the file, `<path>.html` or `<path>/index.html`); every `#anchor` must be an
// id on the target page. Absolute links to the site itself (llms.txt, raw Markdown) are checked too.
// External links are not fetched.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const args = process.argv.slice(2)
/** @param {string} name @param {string} fallback */
const option = (name, fallback) => {
  const index = args.indexOf(`--${name}`)
  return index !== -1 && args[index + 1] ? args[index + 1] : fallback
}

const root = resolve(fileURLToPath(new URL('..', import.meta.url)), option('dir', '.output/public'))
const base = (process.env.NUXT_APP_BASE_URL ?? '/').replace(/\/?$/, '/')
const site = option('site', process.env.NUXT_PUBLIC_SITE_URL ?? 'https://3ig.github.io/knit').replace(/\/$/, '')

if (!existsSync(root)) {
  console.error(`check-links: ${root} does not exist. Run \`pnpm --filter site generate\` first.`)
  process.exit(1)
}

/** @param {string} dir @returns {string[]} */
function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry =>
    entry.isDirectory() ? walk(join(dir, entry.name)) : [join(dir, entry.name)])
}

const isFile = (/** @type {string} */ path) => existsSync(path) && statSync(path).isFile()

/** The file a static host serves for a site path (no base, no leading slash), or null. */
/** @param {string} path */
function resolveFile(path) {
  const clean = path.replace(/\/+$/, '')
  const candidates = path.endsWith('/') || clean === ''
    ? [join(root, clean, 'index.html')]
    : [join(root, clean), join(root, `${clean}.html`), join(root, clean, 'index.html')]
  return candidates.find(isFile) ?? null
}

const decodeEntities = (/** @type {string} */ text) =>
  text.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, '\'').replace(/&lt;/g, '<').replace(/&gt;/g, '>')

/** @type {Map<string, Set<string>>} */
const idCache = new Map()
/** @param {string} file */
function idsOf(file) {
  let ids = idCache.get(file)
  if (!ids) {
    ids = new Set([...readFileSync(file, 'utf8').matchAll(/\s(?:id|name)="([^"]+)"/g)].map(match => decodeEntities(match[1] ?? '')))
    idCache.set(file, ids)
  }
  return ids
}

/** @type {string[]} */
const problems = []
let checked = 0

/**
 * @param {string} source file containing the link (for the report)
 * @param {string} pagePath the page's site path without base, e.g. `docs/models/`
 * @param {string} raw the URL as written
 */
function check(source, pagePath, raw) {
  const url = decodeEntities(raw.trim())
  if (!url || /^(data:|mailto:|tel:|javascript:|blob:)/i.test(url)) return
  let target = url
  if (target.startsWith(`${site}/`) || target === site) target = base + target.slice(site.length + 1)
  else if (/^([a-z][a-z0-9+.-]*:)?\/\//i.test(target)) return
  checked++

  const report = (/** @type {string} */ why) => problems.push(`${relative(root, source)}: ${url} (${why})`)
  const hashAt = target.indexOf('#')
  const fragment = hashAt === -1 ? '' : target.slice(hashAt + 1)
  const path = (hashAt === -1 ? target : target.slice(0, hashAt)).split('?')[0] ?? ''

  /** @type {string | null} */
  let file
  if (path === '') file = source
  else if (path.startsWith('/')) {
    if (!path.startsWith(base) && `${path}/` !== base) return report(`outside the base path ${base}`)
    file = resolveFile(path.slice(base.length))
  }
  else {
    const resolved = new URL(path, `http://x/${pagePath}`).pathname.slice(1)
    file = resolveFile(decodeURIComponent(resolved))
  }
  if (!file) return report('no such page or file')
  if (fragment && file.endsWith('.html')) {
    let id = fragment
    try {
      id = decodeURIComponent(fragment)
    }
    catch { /* keep as written */ }
    if (!idsOf(file).has(id)) report(`no element with id "${id}" on that page`)
  }
}

const files = walk(root)
for (const file of files) {
  const rel = relative(root, file).split('\\').join('/')
  if (file.endsWith('.html')) {
    // The page's URL: `docs/models/index.html` is served at `docs/models/`.
    const pagePath = rel.replace(/index\.html$/, '')
    // Code samples contain literal `href="…"`; they are escaped in HTML, so matching real attributes is safe.
    const html = readFileSync(file, 'utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, '')
    for (const match of html.matchAll(/\s(?:href|src|poster)="([^"]*)"/g)) check(file, pagePath, match[1] ?? '')
    for (const match of html.matchAll(/\ssrcset="([^"]*)"/g)) {
      for (const candidate of (match[1] ?? '').split(',')) check(file, pagePath, candidate.trim().split(/\s+/)[0] ?? '')
    }
  }
  else if (/(^|\/)llms(-full)?\.txt$/.test(rel) || /^docs\/.+\.md$/.test(rel)) {
    // Markdown served as text: check the links that point back at the site.
    const text = readFileSync(file, 'utf8')
    for (const match of text.matchAll(/\]\(([^)\s]+)\)/g)) {
      const url = match[1] ?? ''
      if (url.startsWith(site)) check(file, rel, url)
    }
  }
}

const pages = files.filter(file => file.endsWith('.html')).length
if (problems.length) {
  console.error(`check-links: ${problems.length} broken link(s) in ${pages} pages (base ${base}):\n`)
  for (const problem of [...new Set(problems)]) console.error(`  ${problem}`)
  process.exit(1)
}
console.log(`check-links: ${checked} internal links in ${pages} pages OK (base ${base})`)
