// Assembles `template/` from the Knit repository (run by `prepack`), so `pnpm create knit` always
// scaffolds exactly what the repo ships: the web app, agent files, Docker setup and, optionally,
// the example apps. Monorepo-only details (packages/*, workspace links, docs paths) are rewritten.
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const repo = join(here, '../..')
const out = join(here, 'template')
const SKIP = new Set(['node_modules', '.nuxt', '.output', '.data', '.framework', '.inspectdb'])

rmSync(out, { recursive: true, force: true })

function copy(from, to, transform) {
  const src = join(repo, from)
  const dest = join(out, to)
  if (statSync(src).isDirectory()) {
    for (const entry of readdirSync(src)) {
      if (SKIP.has(entry)) continue
      copy(join(from, entry), join(to, entry), transform)
    }
    return
  }
  mkdirSync(dirname(dest), { recursive: true })
  const text = readFileSync(src)
  writeFileSync(dest, transform ? transform(text.toString(), from) : text)
}

// Agent-facing files: docs and internals live inside @knit-framework/core in a project.
const forProject = text => text
  .replaceAll('packages/core/AGENTS.md', 'node_modules/@knit-framework/core/AGENTS.md')
  .replaceAll('](docs/', '](node_modules/@knit-framework/core/docs/')
  .replaceAll('`docs/', '`node_modules/@knit-framework/core/docs/')
  .replaceAll('(or `docs/models.md`, `docs/admin.md`)', '(or `node_modules/@knit-framework/core/docs/models.md`)')
  .replace('Changing the framework itself (`packages/core`, `packages/cli`)? Also read', 'Curious how Knit works inside? Read')
  .replace(
    'Don\'t edit `packages/core` or `packages/cli` to build an app.',
    'Don\'t edit `node_modules/@knit-framework/*`: override instead (a page, component or translation with the same name in your app wins).',
  )
  .replace(/ Working inside `packages\/core` or `packages\/cli`\? Also read \[[^\]]+\]\([^)]+\)\./, '')

// ── base: every project ─────────────────────────────────────────────────────
copy('AGENTS.md', 'base/AGENTS.md', forProject)
copy('CLAUDE.md', 'base/CLAUDE.md', forProject)
copy('.claude/skills', 'base/.claude/skills', forProject)
for (const f of ['.mcp.json', '.cursor/mcp.json', '.vscode/mcp.json']) copy(f, `base/${f}`)
copy('docker', 'base/docker', (text, from) => from.endsWith('Dockerfile')
  ? text.split('\n').filter(line => !line.includes('packages/')).join('\n')
  : text)
// pnpm refuses to pack dotenv files (they often hold secrets); this one is a placeholder template.
renameSync(join(out, 'base/docker/.env.production.example'), join(out, 'base/docker/_env.production.example'))
copy('docker-compose.yml', 'base/docker-compose.yml', text => text.split('\n').filter(line => !line.includes('/app/packages/')).join('\n'))
for (const f of ['.env.example', 'app/app.vue', 'app/pages/index.vue', 'tsconfig.json']) copy(`apps/web/${f}`, `base/apps/web/${f}`)
// npm drops .gitignore files from packages; create-knit renames this one.
writeFileSync(join(out, 'base/_gitignore'), readFileSync(join(repo, '.gitignore'), 'utf8')
  .replace(/\n# Guides copied into @knit-framework\/core[^\n]*\npackages\/core\/docs\n?/, '\n')
  .replace('.claude/worktrees\n', ''))

// ── examples: the blog and the SPA dashboard, plus the platform showcase page ──
copy('layers/example-blog', 'examples/layers/example-blog')
copy('layers/example-dashboard', 'examples/layers/example-dashboard')
copy('apps/web/app/pages/platform.vue', 'examples/apps/web/app/pages/platform.vue')
copy('apps/web/server/api/demo', 'examples/apps/web/server/api/demo')

// ── versions: what the generated package.json files depend on ─────────────────
const pkg = p => JSON.parse(readFileSync(join(repo, p), 'utf8'))
const core = pkg('packages/core/package.json')
const cli = pkg('packages/cli/package.json')
const root = pkg('package.json')
const versions = {
  knit: pkg('packages/create-knit/package.json').version,
  nuxt: core.dependencies.nuxt,
  drizzleOrm: core.dependencies['drizzle-orm'],
  typescript: root.devDependencies.typescript,
  vueTsc: core.devDependencies['vue-tsc'],
  vitest: root.devDependencies.vitest,
  testUtils: root.devDependencies['@nuxt/test-utils'],
  pg: cli.dependencies.pg,
  typesPg: root.devDependencies['@types/pg'],
  typesNode: root.devDependencies['@types/node'],
  packageManager: root.packageManager,
}
writeFileSync(join(out, 'versions.json'), `${JSON.stringify(versions, null, 2)}\n`)

const count = dir => existsSync(dir) ? readdirSync(dir, { recursive: true }).filter(f => statSync(join(dir, f)).isFile()).length : 0
console.log(`template: ${count(join(out, 'base'))} base files, ${count(join(out, 'examples'))} example files (${relative(repo, out)})`)
