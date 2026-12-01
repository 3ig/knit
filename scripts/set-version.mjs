// Sets one version on everything that is released together: the repo, @knit-framework/core, @knit-framework/cli and
// create-knit (whose projects depend on `^<version>` of the other two).
//   node scripts/set-version.mjs 0.3.0
import { readFileSync, writeFileSync } from 'node:fs'

const version = process.argv[2]
if (!/^\d+\.\d+\.\d+(-[\w.]+)?$/.test(version ?? '')) {
  console.error('Usage: node scripts/set-version.mjs <semver>')
  process.exit(1)
}
for (const file of ['package.json', 'packages/core/package.json', 'packages/cli/package.json', 'packages/create-knit/package.json']) {
  const url = new URL(`../${file}`, import.meta.url)
  const pkg = JSON.parse(readFileSync(url, 'utf8'))
  pkg.version = version
  writeFileSync(url, `${JSON.stringify(pkg, null, 2)}\n`)
  console.log(`${file}: ${version}`)
}
