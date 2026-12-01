// Verifies the published experience end to end: packs @knit-framework/core, @knit-framework/cli and
// create-knit, then generates two projects from the tarballs (with the example apps, and empty).
// In each one it turns on the strictest TypeScript settings a project might use and runs what the
// project's own CI runs (typecheck, lint, `knit check`, tests, a production build), then scaffolds
// an app with `startapp` and `generate` and checks that the result still typechecks, lints and passes.
//
//   node scripts/verify-packages.mjs            (CI runs this on every push)
//   node scripts/verify-packages.mjs --keep     (keep the generated projects to poke at)
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const repo = fileURLToPath(new URL('..', import.meta.url))
const keep = process.argv.includes('--keep')
const work = mkdtempSync(join(tmpdir(), 'knit-verify-'))
const tarballs = join(work, 'tarballs')
const SECRET = { NUXT_BETTER_AUTH_SECRET: 'verify-only-secret-not-used-anywhere-0123456789' }

function run(command, args, cwd, env = {}) {
  console.log(`\n$ ${command} ${args.join(' ')}   (${cwd.replace(work, '<tmp>')})`)
  execFileSync(command, args, { cwd, stdio: 'inherit', env: { ...process.env, ...env } })
}

/** Runs `pnpm -s manage … --json` and parses stdout, which must be the JSON document and nothing else. */
function manageJson(app, args, env = {}) {
  console.log(`\n$ pnpm -s manage ${args.join(' ')}   (${app.replace(work, '<tmp>')})`)
  const stdout = execFileSync('pnpm', ['-s', 'manage', ...args], { cwd: app, stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, ...env }, encoding: 'utf8' })
  try {
    const value = JSON.parse(stdout)
    console.log(JSON.stringify(value))
    return value
  }
  catch {
    throw new Error(`\`knit ${args.join(' ')}\` printed something other than JSON:\n${stdout}`)
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(`verify-packages: ${message}`)
}

/** Everything a generated project promises out of the box. */
function checkProject(app) {
  run('pnpm', ['typecheck'], app)
  run('pnpm', ['lint'], app)
  run('pnpm', ['test'], app)
}

function verify(variant) {
  const app = join(work, variant)
  console.log(`\n━━ ${variant} ━━`)
  run('node', [join(repo, 'packages/create-knit/index.mjs'), app, `--${variant}`], work, { KNIT_CREATE_TARBALLS: tarballs })
  for (const file of ['llms.txt', 'eslint.config.mjs', 'renovate.json', '.github/workflows/ci.yml', '.vscode/extensions.json', '.vscode/settings.json', 'apps/web/test/e2e/smoke.test.ts']) {
    assert(existsSync(join(app, file)), `${variant}: ${file} is missing from the generated project`)
  }

  // The flags core promises to compile under (see apps/web/nuxt.config.ts in the Knit repo).
  const config = join(app, 'apps/web/nuxt.config.ts')
  const strict = `  devtools: { enabled: true },
  typescript: { tsConfig: { compilerOptions: { exactOptionalPropertyTypes: true, noPropertyAccessFromIndexSignature: true, noUncheckedIndexedAccess: true, noImplicitOverride: true } } },`
  const source = readFileSync(config, 'utf8')
  assert(source.includes('  devtools: { enabled: true },'), 'apps/web/nuxt.config.ts changed shape; update this script')
  writeFileSync(config, source.replace('  devtools: { enabled: true },', strict))

  checkProject(app)
  run('pnpm', ['manage', 'check'], app)
  run('pnpm', ['build'], app, SECRET)

  // A setting the server can't use stops it at startup, naming the variable.
  const refused = spawnSync('node', ['apps/web/.output/server/index.mjs'], {
    cwd: app,
    encoding: 'utf8',
    timeout: 30_000,
    env: { ...process.env, ...SECRET, PORT: '0', NUXT_KNIT_DATA_DIR: 'memory://', NUXT_KNIT_AUTO_MIGRATE: 'true' },
  })
  assert(refused.status === 1 && /NUXT_KNIT_AUTO_MIGRATE/.test(refused.stderr), `a server with NUXT_KNIT_AUTO_MIGRATE=true must refuse to start (status ${refused.status}):\n${refused.stderr}`)

  // A new app, plus one file of every kind `generate` writes.
  const started = manageJson(app, ['startapp', 'shop', '--json'])
  assert(started.app === 'shop' && started.files.includes('test/shop.test.ts'), 'startapp --json did not report the app\'s files')
  for (const args of [
    ['task', 'shop', 'cleanup'],
    ['resource', 'shop', 'orders', '--table', 'shopItem'],
    ['channel', 'shop', 'updates'],
    ['command', 'shop', 'shop-report'],
    ['test', 'shop', 'orders', '--table', 'shopItem'],
    ['page', 'shop', 'orders', '--table', 'shopItem'],
    ['page', 'shop', 'about'],
  ]) {
    const generated = manageJson(app, ['generate', ...args, '--json'])
    assert(generated.kind === args[0] && generated.files.length === 1 && existsSync(join(app, generated.files[0])), `generate ${args.join(' ')} did not write its file`)
  }
  const again = spawnSync('pnpm', ['-s', 'manage', 'generate', 'task', 'shop', 'cleanup'], { cwd: app, encoding: 'utf8' })
  assert(again.status === 1 && /already exists/.test(again.stderr), 'generate must refuse to overwrite a file')

  run('pnpm', ['manage', 'makemigrations', '--name', 'shop'], app)
  checkProject(app)
  run('pnpm', ['manage', 'shop-report'], app)
  run('pnpm', ['manage', 'runtask', 'shop.cleanup'], app)
  return app
}

/** Commands that prompt: they work without a terminal when told not to ask, and fail clearly otherwise. */
function verifyNonInteractive(app) {
  run('pnpm', ['manage', 'migrate'], app)
  const created = manageJson(app, ['createsuperuser', '--no-input', '--email', 'ada@example.com', '--json'], { KNIT_SUPERUSER_PASSWORD: 'correct-horse-battery' })
  assert(created.created === true && created.user.email === 'ada@example.com', 'createsuperuser --json did not report the user')
  run('pnpm', ['manage', 'changepassword', 'ada@example.com', '--noinput'], app, { KNIT_NEW_PASSWORD: 'battery-horse-correct' })

  const refused = spawnSync('pnpm', ['-s', 'manage', 'flush'], { cwd: app, stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8' })
  assert(refused.status === 1 && /--no-input/.test(refused.stderr), 'flush without a terminal must exit 1 and name --no-input')
  const flushed = manageJson(app, ['flush', '--yes', '--json'])
  assert(flushed.flushed === true && flushed.tables.includes('auth_user'), 'flush --json did not report the tables')

  // doctor: machine and project checks, as JSON an agent can read (the exit code may be 1 on a
  // CI machine with odd ports; the document must still parse and list Node, pnpm and the project checks).
  const doctor = spawnSync('pnpm', ['-s', 'manage', 'doctor', '--json'], { cwd: app, encoding: 'utf8' })
  const report = JSON.parse(doctor.stdout)
  assert(Array.isArray(report.results) && report.results.some(r => /^Node /.test(r.message)) && report.results.some(r => /^Schema:/.test(r.message)), `doctor --json did not report the machine and project checks:\n${doctor.stdout}`)

  const version = execFileSync('pnpm', ['-s', 'manage', '--version'], { cwd: app, encoding: 'utf8' }).trim()
  assert(version === JSON.parse(readFileSync(join(repo, 'packages/cli/package.json'), 'utf8')).version, `knit --version printed "${version}"`)
}

try {
  for (const pkg of ['core', 'cli', 'create-knit']) {
    run('pnpm', ['pack', '--pack-destination', tarballs], join(repo, 'packages', pkg))
  }
  verifyNonInteractive(verify('examples'))
  verify('no-examples')
  console.log('\n✔ Generated projects (with and without the examples) install, typecheck (strict), lint, test, check and build, before and after `startapp` and `generate`.')
}
finally {
  if (keep) console.log(`\nKept: ${work} (examples/ and no-examples/)`)
  else rmSync(work, { recursive: true, force: true })
}
