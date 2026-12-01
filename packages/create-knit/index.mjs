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

function usage() {
  return `Usage: pnpm create knit [dir] [--examples | --no-examples] [--no-install]

  dir              Folder to create (default: asked, or "my-knit-app")
  --examples       Include the example blog and dashboard apps (default when asked: yes)
  --no-examples    Start empty: just the core layer, ready for \`pnpm manage startapp\`
  --no-install     Only write the files (skip \`pnpm install\` and the initial migration)`
}

function parseArgs(argv) {
  const opts = { dir: undefined, examples: undefined, install: true }
  for (const arg of argv) {
    if (arg === '--examples') opts.examples = true
    else if (arg === '--no-examples') opts.examples = false
    else if (arg === '--no-install') opts.install = false
    else if (arg === '-h' || arg === '--help') {
      console.log(usage())
      process.exit(0)
    }
    else if (arg.startsWith('-')) throw new Error(`Unknown option ${arg}\n\n${usage()}`)
    else if (!opts.dir) opts.dir = arg
    else throw new Error(`Unexpected argument ${arg}\n\n${usage()}`)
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
  const find = prefix => {
    const file = files.find(f => f.startsWith(prefix) && f.endsWith('.tgz'))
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
      manage: 'knit',
      dev: 'pnpm --filter web dev',
      build: 'pnpm --filter web build',
      typecheck: 'pnpm -r typecheck',
      check: 'knit check',
      test: 'knit test',
      services: 'docker compose up -d',
      'services:down': 'docker compose down',
    },
    devDependencies: {
      '@knit-framework/cli': cli,
      '@nuxt/test-utils': versions.testUtils,
      '@types/node': versions.typesNode,
      '@types/pg': versions.typesPg,
      pg: versions.pg,
      typescript: versions.typescript,
      vitest: versions.vitest,
    },
    // Read by the `knit` CLI and the core layer (Django: settings).
    framework: { app: 'apps/web', layersDir: 'layers', migrationsDir: 'server/database/migrations' },
  }))

  writeFileSync(join(target, 'pnpm-workspace.yaml'), [
    'packages:',
    '  - layers/*',
    '  - apps/*',
    '',
    'allowBuilds:',
    '  esbuild: true',
    '  vue-demi: true',
    "  '@parcel/watcher': true",
    "  '@tailwindcss/oxide': true",
    '  unrs-resolver: true',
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
      nuxt: versions.nuxt,
    },
    devDependencies: { typescript: versions.typescript, 'vue-tsc': versions.vueTsc },
  }))
  writeFileSync(join(target, 'apps/web/nuxt.config.ts'), [
    'export default defineNuxtConfig({',
    '  // Installed apps (Django: INSTALLED_APPS). `pnpm manage startapp <name>` adds new ones here.',
    `  extends: [${['@knit-framework/core', ...exampleLayers.map(l => `../../layers/${l}`)].map(e => `'${e}'`).join(', ')}],`,
    "  compatibilityDate: '2026-11-01',",
    '  devtools: { enabled: true },',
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
    "import { defineConfig } from 'vitest/config'",
    '',
    '// `pnpm test` (= `knit test`): unit tests of your apps, and e2e tests that build apps/web.',
    'export default defineConfig({',
    '  test: {',
    '    projects: [',
    "      { test: { name: 'unit', environment: 'node', include: ['layers/*/test/**/*.test.ts', 'apps/*/test/unit/**/*.test.ts'] } },",
    "      { test: { name: 'e2e', environment: 'node', include: ['apps/*/test/e2e/**/*.test.ts'], testTimeout: 60_000, hookTimeout: 300_000, fileParallelism: false } },",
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
    '```',
    '',
    '- Guides: `node_modules/@knit-framework/core/docs/` (start with `getting-started.md`), or online at https://github.com/3ig/knit/tree/main/docs',
    '- Agents: see `AGENTS.md`; the `knit` MCP server is configured in `.mcp.json`.',
    '- Upgrading Knit: https://github.com/3ig/knit/blob/main/docs/upgrading.md',
    ...(examples
      ? [
          '',
          '## Remove the examples',
          '',
          '1. Delete `layers/example-blog` and `layers/example-dashboard`, `apps/web/app/pages/platform.vue` and `apps/web/server/api/demo/`.',
          '2. Remove them from `extends` in `apps/web/nuxt.config.ts` and from `dependencies` in `apps/web/package.json`.',
          '3. `pnpm install`, then `pnpm manage makemigrations --name remove_examples && pnpm manage migrate` (drops their tables).',
        ]
      : []),
    '',
  ].join('\n'))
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
  console.log(`\n${bold('Knit')} ${dim(`v${versions.knit}`)}: the batteries-included TypeScript framework\n`)

  try {
    const dir = opts.dir ?? await ask(rl, 'Project folder?', 'my-knit-app')
    const target = resolve(dir)
    if (existsSync(target) && readdirSync(target).length) throw new Error(`${dir} already exists and is not empty.`)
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
        return
      }
      if (!run('pnpm', ['install'], target)) throw new Error('pnpm install failed (see above).')
      if (!run('pnpm', ['manage', 'makemigrations', '--name', 'initial'], target)) throw new Error('Creating the initial migration failed (see above).')
    }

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
  process.exit(1)
})
