#!/usr/bin/env node
// `pnpm create knit [dir]` (or `npm create knit@latest`): scaffolds a Knit project.
//
//   pnpm create knit my-app                 # asks whether to include the example apps
//   pnpm create knit my-app --no-examples   # an empty project: core + your first app later
//   pnpm create knit my-app --examples --no-install
//
// Plain Node, no dependencies, so it starts instantly.
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, relative, resolve } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { fileURLToPath } from 'node:url'

const template = join(dirname(fileURLToPath(import.meta.url)), 'template')
const versions = JSON.parse(readFileSync(join(template, 'versions.json'), 'utf8'))
const color = (code, text) => (process.stdout.isTTY && !process.env.NO_COLOR ? `\x1b[${code}m${text}\x1b[0m` : text)
const bold = text => color('1', text)
const dim = text => color('2', text)
// A coded error (KNIT_E2101…); this script runs before @knit-framework/core is installed.
const fail = (code, message) => Object.assign(new Error(message), { code })
const errorDocs = code => `https://3ig.github.io/knit/docs/errors/${code}`

function usage() {
  return `Usage: pnpm create knit [dir] [--examples | --no-examples] [--no-install] [--no-git]

  dir              Folder to create (default: asked, or "my-knit-app")
  --examples       Include the example blog and dashboard apps (default when asked: yes)
  --no-examples    Start empty: just the core layer, ready for \`pnpm manage startapp\`
  --no-install     Only write the files (skip \`pnpm install\` and the initial migration)
  --no-git         Don't run \`git init\` and make the first commit (also skipped inside an
                   existing repository, or when git is not installed)`
}

function parseArgs(argv) {
  const opts = { dir: undefined, examples: undefined, install: true, git: true }
  for (const arg of argv) {
    if (arg === '--examples') opts.examples = true
    else if (arg === '--no-examples') opts.examples = false
    else if (arg === '--no-install') opts.install = false
    else if (arg === '--no-git') opts.git = false
    else if (arg === '-h' || arg === '--help') {
      console.log(usage())
      process.exit(0)
    }
    else if (arg.startsWith('-')) throw fail('KNIT_E2101', `Unknown option ${arg}\n\n${usage()}`)
    else if (!opts.dir) opts.dir = arg
    else throw fail('KNIT_E2101', `Unexpected argument ${arg}\n\n${usage()}`)
  }
  return opts
}

async function ask(rl, question, fallback) {
  if (!rl) return fallback
  const answer = (await rl.question(`${question} ${dim(`(${fallback})`)} `)).trim()
  return answer || fallback
}

/** `KNIT_CREATE_TARBALLS=<dir>`: depend on local `pnpm pack` output instead of npm (for testing). */
function localPackages() {
  const dir = process.env.KNIT_CREATE_TARBALLS
  if (!dir) return undefined
  const files = readdirSync(dir)
  const find = (prefix) => {
    const file = files.find(f => f.startsWith(prefix) && f.endsWith('.tgz'))
    // internal: KNIT_CREATE_TARBALLS is only set by Knit's own tests
    if (!file) throw new Error(`KNIT_CREATE_TARBALLS: no ${prefix}*.tgz in ${dir}`)
    return `file:${resolve(dir, file)}`
  }
  return { core: find('knit-framework-core-'), cli: find('knit-framework-cli-') }
}

const json = value => `${JSON.stringify(value, null, 2)}\n`

function writeProject(target, name, examples) {
  cpSync(join(template, 'base'), target, { recursive: true })
  renameSync(join(target, '_gitignore'), join(target, '.gitignore'))
  renameSync(join(target, 'docker/_env.production.example'), join(target, 'docker/.env.production.example'))
  if (examples) cpSync(join(template, 'examples'), target, { recursive: true })

  const local = localPackages()
  const knit = local ? undefined : `^${versions.knit}`
  const core = local?.core ?? knit
  const cli = local?.cli ?? knit

  writeFileSync(join(target, 'package.json'), json({
    name,
    version: '0.0.1',
    private: true,
    type: 'module',
    packageManager: versions.packageManager,
    engines: { node: '>=22' },
    scripts: {
      'manage': 'knit',
      'dev': 'pnpm --filter web dev',
      'build': 'pnpm --filter web build',
      // The app (and every layer it extends), then tests and commands, which run outside Nuxt.
      'typecheck': 'pnpm -r typecheck && tsc -p tsconfig.test.json',
      'lint': 'eslint .',
      'check': 'knit check',
      'test': 'knit test',
      'services': 'docker compose up -d',
      'services:down': 'docker compose down',
    },
    devDependencies: {
      '@knit-framework/cli': cli,
      // Also at the root, so `node_modules/@knit-framework/core/docs` (the guides) is there to read.
      '@knit-framework/core': core,
      '@nuxt/test-utils': versions.testUtils,
      '@types/node': versions.typesNode,
      '@types/pg': versions.typesPg,
      'eslint': versions.eslint,
      'pg': versions.pg,
      'typescript': versions.typescript,
      'vitest': versions.vitest,
    },
    // Project settings, read by the `knit` CLI and the core layer.
    knit: { app: 'apps/web', layersDir: 'layers', migrationsDir: 'server/database/migrations', template: versions.knit },
  }))

  writeFileSync(join(target, 'pnpm-workspace.yaml'), [
    'packages:',
    '  - layers/*',
    '  - apps/*',
    '',
    'allowBuilds:',
    '  esbuild: true',
    '  vue-demi: true',
    '  \'@parcel/watcher\': true',
    '  \'@tailwindcss/oxide\': true',
    '  unrs-resolver: true',
    '  # Pulled in by OpenTelemetry\'s exporter (docs/observability.md); its script only prints a notice.',
    '  protobufjs: false',
    ...(local ? ['', '# Local @knit-framework packages (KNIT_CREATE_TARBALLS)', 'overrides:', `  '@knit-framework/core': '${local.core}'`, `  '@knit-framework/cli': '${local.cli}'`] : []),
    '',
  ].join('\n'))

  const exampleLayers = examples ? ['example-blog', 'example-dashboard'] : []
  writeFileSync(join(target, 'apps/web/package.json'), json({
    name: 'web',
    version: '0.0.1',
    private: true,
    type: 'module',
    scripts: { dev: 'nuxt dev', build: 'nuxt build', preview: 'nuxt preview', postinstall: 'nuxt prepare', typecheck: 'nuxt typecheck' },
    dependencies: {
      '@knit-framework/core': core,
      ...Object.fromEntries(exampleLayers.map(l => [l, 'workspace:*'])),
      'nuxt': versions.nuxt,
    },
    devDependencies: { '@nuxt/eslint': versions.nuxtEslint, 'eslint': versions.eslint, 'typescript': versions.typescript, 'vue-tsc': versions.vueTsc },
  }))
  writeFileSync(join(target, 'apps/web/nuxt.config.ts'), [
    'import { fileURLToPath } from \'node:url\'',
    '',
    'export default defineNuxtConfig({',
    '  // Installed apps. `pnpm manage startapp <name>` adds new ones here.',
    `  extends: [${['@knit-framework/core', ...exampleLayers.map(l => `../../layers/${l}`)].map(e => `'${e}'`).join(', ')}],`,
    '  modules: [\'@nuxt/eslint\'],',
    '  compatibilityDate: \'2026-11-01\',',
    '  devtools: { enabled: true },',
    '  // `pnpm lint` runs from the workspace root (eslint.config.mjs there), so layers are linted too.',
    '  eslint: { config: { rootDir: fileURLToPath(new URL(\'../..\', import.meta.url)), autoInit: false } },',
    '})',
    '',
  ].join('\n'))
  for (const layer of exampleLayers) {
    const path = join(target, 'layers', layer, 'package.json')
    const pkg = JSON.parse(readFileSync(path, 'utf8'))
    pkg.dependencies['@knit-framework/core'] = core
    writeFileSync(path, json(pkg))
  }
  mkdirSync(join(target, 'layers'), { recursive: true })
  writeFileSync(join(target, 'layers/.gitkeep'), '')

  writeFileSync(join(target, 'vitest.config.ts'), [
    'import { defineConfig } from \'vitest/config\'',
    '',
    '// `pnpm test` (= `knit test`): unit tests of your apps, and e2e tests that build apps/web.',
    'export default defineConfig({',
    '  test: {',
    '    // A project without tests yet is not a failure.',
    '    passWithNoTests: true,',
    '    projects: [',
    '      { test: { name: \'unit\', environment: \'node\', include: [\'layers/*/test/**/*.test.ts\', \'apps/*/test/unit/**/*.test.ts\'] } },',
    '      { test: { name: \'e2e\', environment: \'node\', include: [\'apps/*/test/e2e/**/*.test.ts\'], testTimeout: 60_000, hookTimeout: 300_000, fileParallelism: false } },',
    '    ],',
    '  },',
    '})',
    '',
  ].join('\n'))

  writeFileSync(join(target, 'README.md'), [
    `# ${name}`,
    '',
    `A [Knit](https://github.com/3ig/knit) project.${examples ? ' It includes the example apps in `layers/example-*` (see "Remove the examples" below).' : ''}`,
    '',
    '```bash',
    'pnpm dev                           # http://localhost:3000/admin',
    'pnpm manage startapp shop          # a new app in layers/shop',
    'pnpm manage makemigrations && pnpm manage migrate',
    'pnpm manage describe               # everything this project contains',
    'pnpm lint && pnpm typecheck && pnpm test   # what CI runs (.github/workflows/ci.yml)',
    '```',
    '',
    '- Guides: `node_modules/@knit-framework/core/docs/` (start with `getting-started.md`), or online at https://3ig.github.io/knit/docs',
    '- Agents: see `AGENTS.md`; the `knit` MCP server is configured in `.mcp.json`.',
    '- Upgrading Knit: https://3ig.github.io/knit/docs/upgrading',
    ...(examples
      ? [
          '',
          '## Remove the examples',
          '',
          '1. Delete `layers/example-blog` and `layers/example-dashboard`, `apps/web/app/pages/platform.vue` and `apps/web/server/api/demo/`.',
          '2. Remove them from `extends` in `apps/web/nuxt.config.ts` and from `dependencies` in `apps/web/package.json`.',
          '3. `pnpm install`, then `pnpm manage makemigrations --name remove_examples && pnpm manage migrate` (drops their tables).',
          '4. Decide who may create an account: `allowSignup` in `apps/web/app/app.config.ts` is `true` for the blog\'s comments; set it to `false` if only you add users.',
        ]
      : []),
    '',
  ].join('\n'))
}

/**
 * `git init` and a first commit, so the project starts with a clean history to diff against.
 * Quietly does nothing without git, inside an existing repository, or when git can't commit
 * (no user.name/user.email yet, a signing prompt…).
 */
function initGit(target) {
  const git = (...args) => spawnSync('git', args, { cwd: target, stdio: 'ignore' }).status === 0
  if (!git('--version') || git('rev-parse', '--is-inside-work-tree')) return false
  if (!git('init', '--quiet')) return false
  return git('add', '--all') && git('commit', '--quiet', '--message', 'Initial commit from create-knit')
}

function run(command, args, cwd) {
  console.log(dim(`$ ${command} ${args.join(' ')}`))
  const result = spawnSync(command, args, { cwd, stdio: 'inherit', shell: process.platform === 'win32' })
  return result.status === 0
}

async function main() {
  const opts = parseArgs(process.argv.slice(2))
  const interactive = process.stdin.isTTY && process.stdout.isTTY
  const rl = interactive ? createInterface({ input: process.stdin, output: process.stdout }) : undefined
  console.log(`\n${bold('Knit')} ${dim(`v${versions.knit}`)}: the batteries-included full-stack framework for TypeScript\n`)

  try {
    const dir = opts.dir ?? await ask(rl, 'Project folder?', 'my-knit-app')
    const target = resolve(dir)
    if (existsSync(target) && readdirSync(target).length) throw fail('KNIT_E2102', `${dir} already exists and is not empty.`)
    const examples = opts.examples ?? (rl ? !/^n/i.test(await ask(rl, 'Include the example apps (blog, dashboard)?', 'Y/n')) : true)
    rl?.close()

    const name = basename(target).toLowerCase().replace(/[^a-z0-9._-]+/g, '-') || 'knit-app'
    writeProject(target, name, examples)
    console.log(`Created ${bold(relative(process.cwd(), target) || '.')}${examples ? ' with the example apps' : ''}.`)

    const cd = relative(process.cwd(), target)
    if (opts.install) {
      const hasPnpm = spawnSync('pnpm', ['--version'], { stdio: 'ignore', shell: process.platform === 'win32' }).status === 0
      if (!hasPnpm) {
        console.log(`\npnpm is required (Knit projects are pnpm workspaces): ${bold('npm install -g pnpm')} or ${bold('corepack enable')}, then:`)
        console.log(`  cd ${cd} && pnpm install && pnpm manage makemigrations --name initial`)
        if (opts.git) initGit(target)
        return
      }
      if (!run('pnpm', ['install'], target)) throw fail('KNIT_E2010', 'pnpm install failed (see above).')
      if (!run('pnpm', ['manage', 'makemigrations', '--name', 'initial'], target)) throw fail('KNIT_E2103', 'Creating the initial migration failed (see above).')
    }

    // Last, so the first commit holds the lockfile and the initial migration too.
    if (opts.git && initGit(target)) console.log(dim('Initialized a git repository with the first commit.'))

    console.log(`\n${bold('Next:')}`)
    if (cd) console.log(`  cd ${cd}`)
    if (!opts.install) console.log('  pnpm install && pnpm manage makemigrations --name initial')
    console.log('  pnpm dev              # then open http://localhost:3000/admin to create your admin')
    console.log('  pnpm manage startapp <name>   # your first app\n')
  }
  finally {
    rl?.close()
  }
}

main().catch((error) => {
  console.error(`\n${color('31', 'Error:')} ${error instanceof Error ? error.message : String(error)}`)
  const code = error?.code
  if (typeof code === 'string' && /^KNIT_E\d{4}$/.test(code)) console.error(dim(`See ${code} · ${errorDocs(code)}`))
  process.exit(1)
})
