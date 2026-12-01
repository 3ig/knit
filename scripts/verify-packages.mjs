// Verifies the published experience end to end: packs @knit-framework/core, @knit-framework/cli and
// create-knit, generates a project from the tarballs (with the example apps), turns on the strictest
// TypeScript settings a project might use, then runs typecheck, `knit check` and a production build.
//
//   node scripts/verify-packages.mjs            (CI runs this on every push)
//   node scripts/verify-packages.mjs --keep     (keep the generated project to poke at)
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const repo = fileURLToPath(new URL('..', import.meta.url))
const keep = process.argv.includes('--keep')
const work = mkdtempSync(join(tmpdir(), 'knit-verify-'))
const tarballs = join(work, 'tarballs')
const app = join(work, 'app')

function run(command, args, cwd, env = {}) {
  console.log(`\n$ ${command} ${args.join(' ')}   (${cwd.replace(work, '<tmp>')})`)
  execFileSync(command, args, { cwd, stdio: 'inherit', env: { ...process.env, ...env } })
}

try {
  for (const pkg of ['core', 'cli', 'create-knit']) {
    run('pnpm', ['pack', '--pack-destination', tarballs], join(repo, 'packages', pkg))
  }
  run('node', [join(repo, 'packages/create-knit/index.mjs'), app, '--examples'], work, { KNIT_CREATE_TARBALLS: tarballs })

  // The flags core promises to compile under (see apps/web/nuxt.config.ts in the Knit repo).
  const config = join(app, 'apps/web/nuxt.config.ts')
  writeFileSync(config, readFileSync(config, 'utf8').replace(
    '  devtools: { enabled: true },',
    `  devtools: { enabled: true },
  typescript: { tsConfig: { compilerOptions: { exactOptionalPropertyTypes: true, noPropertyAccessFromIndexSignature: true, noUncheckedIndexedAccess: true, noImplicitOverride: true } } },`,
  ))

  run('pnpm', ['typecheck'], app)
  run('pnpm', ['manage', 'check'], app)
  run('pnpm', ['build'], app, { NUXT_BETTER_AUTH_SECRET: 'verify-only-secret-not-used-anywhere-0123456789' })
  console.log('\n✔ The packages install, typecheck (strict), check and build as a generated project.')
}
finally {
  if (keep) console.log(`\nKept: ${app}`)
  else rmSync(work, { recursive: true, force: true })
}
