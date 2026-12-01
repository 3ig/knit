// Verifies the published experience end to end: packs @knit-framework/core, @knit-framework/cli and
// create-knit, then checks three projects made from the tarballs:
//   examples     with the example apps: strict typecheck, lint, `knit check`, a production build,
//                then `startapp` + `generate`, then typecheck, lint and tests again, and the
//                commands that must work without a terminal;
//   no-examples  the same on an empty project;
//   upgrade      a project from the published create-knit 0.4.1, upgraded to the tarballs.
// The three run in parallel, each logging to its own file (printed when one fails).
//
//   node scripts/verify-packages.mjs                    (CI runs this on every push)
//   node scripts/verify-packages.mjs --only upgrade     (one variant, in this terminal)
//   node scripts/verify-packages.mjs --sequential       (all three, one after another, in this terminal)
//   node scripts/verify-packages.mjs --keep             (keep the generated projects to poke at)
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { createWriteStream, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const repo = fileURLToPath(new URL('..', import.meta.url))
const argv = process.argv.slice(2)
const option = name => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : undefined)
const keep = argv.includes('--keep')
const VARIANTS = ['examples', 'no-examples', 'upgrade']
const only = option('--only')
if (only && !VARIANTS.includes(only)) throw new Error(`--only takes one of: ${VARIANTS.join(', ')}`)
// A variant started by the parallel parent shares its work folder and tarballs.
const ownsWork = !option('--work')
const work = option('--work') ?? mkdtempSync(join(tmpdir(), 'knit-verify-'))
const tarballs = join(work, 'tarballs')
const SECRET = { NUXT_BETTER_AUTH_SECRET: 'verify-only-secret-not-used-anywhere-0123456789' }

/** How long each step took, for the summary at the end. */
const timings = []
function timed(label, fn) {
  const started = Date.now()
  try {
    return fn()
  }
  finally {
    timings.push({ label, ms: Date.now() - started })
  }
}

function run(command, args, cwd, env = {}) {
  const label = `${command} ${args.join(' ')}   (${cwd.replace(work, '<tmp>')})`
  console.log(`\n$ ${label}`)
  timed(label, () => execFileSync(command, args, { cwd, stdio: 'inherit', env: { ...process.env, ...env } }))
}

function printTimings(title) {
  const total = timings.reduce((sum, t) => sum + t.ms, 0)
  const slowest = [...timings].sort((a, b) => b.ms - a.ms).slice(0, 8)
  console.log(`\n${title}: ${Math.round(total / 1000)}s in ${timings.length} steps. Slowest:`)
  for (const t of slowest) console.log(`  ${String(Math.round(t.ms / 1000)).padStart(4)}s  ${t.label}`)
}

/** Runs `pnpm -s manage … --json` and parses stdout, which must be the JSON document and nothing else. */
function manageJson(app, args, env = {}) {
  console.log(`\n$ pnpm -s manage ${args.join(' ')}   (${app.replace(work, '<tmp>')})`)
  const stdout = timed(`pnpm -s manage ${args.join(' ')}`, () => execFileSync('pnpm', ['-s', 'manage', ...args], { cwd: app, stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, ...env }, encoding: 'utf8' }))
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

/**
 * Everything a generated project promises out of the box. The tests (whose end-to-end half builds
 * the app) run once, after `startapp` and `generate`: that run covers the project's own tests too.
 */
function checkProject(app, { tests = true } = {}) {
  run('pnpm', ['typecheck'], app)
  run('pnpm', ['lint'], app)
  if (tests) run('pnpm', ['test'], app)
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

  checkProject(app, { tests: false })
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
    ['policy', 'shop', 'shopItem'],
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

/**
 * `knit upgrade` on a real older project: one made by the published create-knit 0.4.1, with a
 * pre-0.4 variable name added, bumped by hand to these tarballs (0.4.1 has no `upgrade` command),
 * then upgraded with `--from 0.3.2`: the codemods run, the template version is recorded, and the
 * project still typechecks and passes `check`.
 */
function verifyUpgrade() {
  console.log('\n━━ upgrade from 0.4.1 ━━')
  const app = join(work, 'upgrade')
  run('pnpm', ['dlx', 'create-knit@0.4.1', app, '--no-examples'], work)
  writeFileSync(join(app, 'apps/web/.env.example'), `${readFileSync(join(app, 'apps/web/.env.example'), 'utf8')}NUXT_FRAMEWORK_AUTO_MIGRATE=dev\n`)
  // CI machines have no git identity: commit as a test user.
  const gitUser = { GIT_AUTHOR_NAME: 'Knit verify', GIT_AUTHOR_EMAIL: 'verify@example.com', GIT_COMMITTER_NAME: 'Knit verify', GIT_COMMITTER_EMAIL: 'verify@example.com' }
  run('git', ['add', '-A'], app)
  run('git', ['commit', '-qm', 'a pre-0.4 name'], app, gitUser)
  const tgz = name => join(tarballs, execFileSync('ls', [tarballs], { encoding: 'utf8' }).split('\n').find(f => f.startsWith(name)))
  // Overrides, not `pnpm up`: the CLI tarball depends on a core version that may not be on npm yet.
  const workspace = join(app, 'pnpm-workspace.yaml')
  writeFileSync(workspace, `${readFileSync(workspace, 'utf8').trimEnd()}\noverrides:\n  '@knit-framework/core': 'file:${tgz('knit-framework-core-')}'\n  '@knit-framework/cli': 'file:${tgz('knit-framework-cli-')}'\n`)
  run('pnpm', ['install', '--no-frozen-lockfile'], app)
  run('git', ['add', '-A'], app)
  run('git', ['commit', '-qm', 'bump knit by hand'], app, gitUser)
  const report = manageJson(app, ['upgrade', '--from', '0.3.2', '--json'], { KNIT_UPGRADE_TARBALLS: tarballs })
  assert(report.codemods.some(c => c.files.includes('apps/web/.env.example')), 'upgrade did not run the 0.4 codemods')
  assert(readFileSync(join(app, 'apps/web/.env.example'), 'utf8').includes('NUXT_KNIT_AUTO_MIGRATE=dev'), 'upgrade did not rename NUXT_FRAMEWORK_AUTO_MIGRATE')
  const version = JSON.parse(readFileSync(join(repo, 'packages/core/package.json'), 'utf8')).version
  assert(JSON.parse(readFileSync(join(app, 'package.json'), 'utf8')).knit.template === version, 'upgrade did not record the template version')
  run('pnpm', ['typecheck'], app)
  run('pnpm', ['manage', 'check'], app)
  const again = manageJson(app, ['upgrade', version, '--from', version, '--dry-run', '--json'], { KNIT_UPGRADE_TARBALLS: tarballs })
  assert(again.codemods.length === 0, 'a second upgrade must find nothing to change')
}

function pack() {
  for (const pkg of ['core', 'cli', 'create-knit']) {
    run('pnpm', ['pack', '--pack-destination', tarballs], join(repo, 'packages', pkg))
  }
}

function runVariant(variant) {
  if (variant === 'examples') verifyNonInteractive(verify('examples'))
  else if (variant === 'no-examples') verify('no-examples')
  else verifyUpgrade()
}

/** Runs each variant as a child process with its own log; resolves with the ones that failed. */
async function runParallel() {
  const results = await Promise.all(VARIANTS.map(variant => new Promise((resolve) => {
    const log = join(work, `${variant}.log`)
    const out = createWriteStream(log)
    const started = Date.now()
    const child = spawn(process.execPath, [fileURLToPath(import.meta.url), '--only', variant, '--work', work], { stdio: ['ignore', 'pipe', 'pipe'] })
    child.stdout.pipe(out)
    child.stderr.pipe(out)
    child.on('close', (code) => {
      const seconds = Math.round((Date.now() - started) / 1000)
      console.log(`${code === 0 ? '✔' : '✖'} ${variant} (${seconds}s)`)
      resolve({ variant, code, log })
    })
  })))
  for (const { variant, code, log } of results) {
    const text = readFileSync(log, 'utf8')
    // Each variant's own timing summary, and the tail of the log when it failed.
    const summary = text.slice(text.lastIndexOf('\n' + variant + ':'))
    if (code === 0) console.log(summary.trimEnd())
    else console.log(`\n━━ ${variant} failed; the end of ${log}:\n${text.split('\n').slice(-60).join('\n')}`)
  }
  return results.filter(r => r.code !== 0).map(r => r.variant)
}

try {
  if (only) {
    if (ownsWork) pack()
    runVariant(only)
    printTimings(only)
  }
  else if (argv.includes('--sequential')) {
    pack()
    for (const variant of VARIANTS) runVariant(variant)
    printTimings('all')
  }
  else {
    pack()
    console.log(`\nChecking ${VARIANTS.join(', ')} in parallel (logs in ${work}/<variant>.log)…`)
    const failed = await runParallel()
    if (failed.length) {
      console.error(`\n✖ Failed: ${failed.join(', ')}`)
      process.exitCode = 1
    }
  }
  if (!process.exitCode && !only) console.log('\n✔ Generated projects (with and without the examples) install, typecheck (strict), lint, test, check and build, before and after `startapp` and `generate`, and an 0.4.1 project upgrades.')
}
finally {
  if (keep || process.exitCode) console.log(`\nKept: ${work}`)
  else if (ownsWork) rmSync(work, { recursive: true, force: true })
}
