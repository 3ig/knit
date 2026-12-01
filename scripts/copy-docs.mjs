// Copies the guides (docs/**) into the package being packed, so `knit mcp`'s `knit_docs` tool
// works in projects that install @knit-framework/core from npm. Run as a `prepack` script from packages/core.
// Folders are kept (docs/reference/, docs/errors/, …); the screenshots and site assets stay behind.
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { packageLink, REPO_BLOB_URL, repoUrl, rewriteLinks } from './doc-links.mjs'

const source = new URL('../docs/', import.meta.url).pathname
const target = join(process.cwd(), 'docs')
const SKIP = new Set(['screenshots', 'assets'])
// GitHub links point at this release's tag, so they match the docs (and code) of the installed version.
const { version } = JSON.parse(readFileSync(join(process.cwd(), 'package.json'), 'utf8'))
const ref = `v${version}`

/** @param {string} dir @returns {string[]} files relative to `source` */
function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name)
    if (entry.name.startsWith('.')) return []
    if (!entry.isDirectory()) return [relative(source, full)]
    // Only the top-level screenshots/ and assets/ folders are site-only.
    return relative(source, full) === entry.name && SKIP.has(entry.name) ? [] : walk(full)
  })
}

rmSync(target, { recursive: true, force: true })
let count = 0
// Links to files outside docs/ (the repo's CHANGELOG, examples, tests) don't exist inside the
// package: point them at GitHub. Links between guides stay relative and keep working.
// The rules live in scripts/doc-links.mjs, shared with the documentation site.
for (const file of walk(source)) {
  const dest = join(target, file)
  mkdirSync(join(dest, '..'), { recursive: true })
  const text = readFileSync(join(source, file), 'utf8')
  const from = `docs/${file.split('\\').join('/')}`
  // The generated reference (reference/reference.json) links each symbol to its source on GitHub.
  const output = file.endsWith('.md')
    ? rewriteLinks(text, (link, kind) => packageLink(link, kind, from, ref))
    : file.endsWith('.json') ? text.split(REPO_BLOB_URL).join(repoUrl('blob', ref)) : text
  writeFileSync(dest, output)
  if (file.endsWith('.md')) count++
}
console.log(`Copied ${count} guides into ${target} (GitHub links at ${ref})`)
