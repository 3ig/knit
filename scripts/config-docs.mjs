// Regenerates the settings tables in docs/configuration.md from the config schema
// (packages/core/shared/config-schema.ts), the one place every setting is described.
//
//   pnpm docs:config                       (write)
//   pnpm docs:config --check               (exit 1 when the file is out of date)
import { readFileSync, writeFileSync } from 'node:fs'
import { withSettingsTables } from '../packages/core/shared/config-schema.ts'

const file = new URL('../docs/configuration.md', import.meta.url)
const current = readFileSync(file, 'utf8')
const next = withSettingsTables(current)
if (process.argv.includes('--check')) {
  if (current !== next) {
    console.error('docs/configuration.md is out of date. Run `pnpm docs:config`.')
    process.exit(1)
  }
  console.log('docs/configuration.md is up to date.')
}
else if (current !== next) {
  writeFileSync(file, next)
  console.log('Updated the settings tables in docs/configuration.md.')
}
