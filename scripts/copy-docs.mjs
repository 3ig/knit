// Copies the guides (docs/*.md) into the package being packed, so `knit mcp`'s `knit_docs` tool
// works in projects that install @knit-framework/core from npm. Run as a `prepack` script from packages/core.
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const source = new URL('../docs/', import.meta.url).pathname
const target = join(process.cwd(), 'docs')
rmSync(target, { recursive: true, force: true })
mkdirSync(target, { recursive: true })
// Links to files outside docs/ (the repo's CHANGELOG, examples, tests) don't exist inside the
// package: point them at GitHub. Links between guides stay relative and keep working.
const REPO = 'https://github.com/3ig/knit/blob/main/'
for (const file of readdirSync(source).filter(f => f.endsWith('.md'))) {
  const text = readFileSync(join(source, file), 'utf8')
    .replace(/\]\(\.\.\/([^)]+)\)/g, (_m, path) => `](${REPO}${path})`)
    .replace(/(\]\(|src=")screenshots\//g, (_m, prefix) => `${prefix}${REPO.replace('/blob/', '/raw/')}docs/screenshots/`)
  writeFileSync(join(target, file), text)
}
console.log(`Copied ${readdirSync(target).length} guides into ${target}`)
