// Keeps docs/errors/ in step with the error registry (packages/core/shared/error-codes.ts):
// regenerates the tables in docs/errors/index.md and creates a page skeleton for every code that has
// none yet (fill it in by hand: that is the point of the page).
//
//   pnpm docs:errors            (write)
//   pnpm docs:errors --check    (exit 1 when the index is stale or a page is missing)
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { ERROR_CODES, withErrorIndex } from '../packages/core/shared/error-codes.ts'

const dir = new URL('../docs/errors/', import.meta.url)
const check = process.argv.includes('--check')
const problems = []

const indexFile = new URL('index.md', dir)
const index = readFileSync(indexFile, 'utf8')
const next = withErrorIndex(index)
if (next !== index) {
  if (check) problems.push('docs/errors/index.md is out of date.')
  else writeFileSync(indexFile, next)
}

for (const [code, info] of Object.entries(ERROR_CODES)) {
  const page = new URL(`${code}.md`, dir)
  if (existsSync(page)) continue
  if (check) {
    problems.push(`docs/errors/${code}.md is missing.`)
    continue
  }
  writeFileSync(page, `# ${code}: ${info.title}\n\n<!-- TODO: what you see, why it happens, how to fix it. -->\n\n## What you see\n\n## Why\n\n## How to fix it\n\n## See also\n\n- [All error codes](index.md)\n`)
  console.log(`Created docs/errors/${code}.md (fill it in).`)
}

if (problems.length) {
  console.error(`${problems.join('\n')}\nRun \`pnpm docs:errors\`.`)
  process.exit(1)
}
if (check) console.log('docs/errors is up to date.')
