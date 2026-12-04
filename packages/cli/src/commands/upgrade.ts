/**
 * `knit upgrade [version]`: moves a project to a new Knit version in one reviewable diff.
 *
 * 1. Checks the git tree is clean (so the result is one diff), reads the installed version and
 *    finds the target (`pnpm view @knit-framework/core version`, or the argument).
 * 2. Bumps every `@knit-framework/*` dependency with pnpm.
 * 3. Runs itself again with the *new* CLI (`--resume-from <old version>`), because only the new
 *    version knows its own codemods and template. That run:
 *    - applies the codemods of every version in between (`src/upgrades`), to tracked files only;
 *    - replaces the template files Knit owns (skills, llms.txt, CLAUDE.md, MCP configs) with the
 *      new version's, and saves the new version's copy of files you usually edit (AGENTS.md, CI,
 *      Docker) to `.knit/upgrade/<version>/` when yours differ, for you to compare;
 *    - generates the migration for Knit's own tables, if they changed;
 *    - records the version as `"knit": { "template": … }` in package.json;
 *    - prints what is left to do by hand.
 *
 * `--dry-run` changes nothing and reports what would happen.
 */
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { knitError } from '@knit-framework/core/errors'
import { defineCommand } from 'citty'
import { consola } from 'consola'
import { dirname, join, relative } from 'pathe'
import { packageJsonPath } from '../doctor-checks'
import { resolveProject } from '../project'
import { COMPARED_TEMPLATE_FILES, compareVersions, OWNED_TEMPLATE_FILES, runCodemods, stepsBetween, UPGRADE_STEPS } from '../upgrades'

const shell = process.platform === 'win32'

/** The installed `@knit-framework/core` version, as the app resolves it. */
export function installedKnitVersion(appDir: string): string | undefined {
  const file = packageJsonPath('@knit-framework/core', appDir)
  return file ? (JSON.parse(readFileSync(file, 'utf8')) as { version?: string }).version : undefined
}

function run(command: string, args: string[], cwd: string, quiet: boolean): { status: number | null, stdout: string } {
  const result = spawnSync(command, args, { cwd, encoding: 'utf8', shell, stdio: ['inherit', 'pipe', quiet ? 'pipe' : 'inherit'] })
  if (!quiet && result.stdout) process.stderr.write(result.stdout)
  return { status: result.status, stdout: result.stdout ?? '' }
}

/** Files git tracks (plus untracked, not ignored), relative to the root. Falls back to a walk without git. */
function projectFiles(root: string): string[] {
  const listed = spawnSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8' })
  if (listed.status === 0) return listed.stdout.split('\n').filter(Boolean)
  const out: string[] = []
  const walk = (dir: string): void => {
    for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
      if (['node_modules', '.git', '.nuxt', '.output', '.data', '.knit', 'dist'].includes(entry.name)) continue
      const path = dir ? `${dir}/${entry.name}` : entry.name
      if (entry.isDirectory()) walk(path)
      else out.push(path)
    }
  }
  walk('')
  return out
}

/**
 * The new version's project template: the `template/base` folder of the create-knit package
 * (`npm pack create-knit@<version>`), or of the tarball in KNIT_UPGRADE_TARBALLS (Knit's own tests).
 */
function fetchTemplate(version: string, quiet: boolean): string {
  const work = mkdtempSync(join(tmpdir(), 'knit-upgrade-'))
  const local = process.env.KNIT_UPGRADE_TARBALLS
  let tarball: string | undefined
  if (local) {
    const file = readdirSync(local).find(f => f.startsWith('create-knit-') && f.endsWith('.tgz'))
    if (file) tarball = join(local, file)
  }
  else {
    const packed = run('npm', ['pack', `create-knit@${version}`, '--pack-destination', work, '--silent'], work, true)
    const file = packed.stdout.trim().split('\n').pop()
    if (packed.status === 0 && file) tarball = join(work, file)
  }
  if (!tarball || run('tar', ['-xzf', tarball, '-C', work], work, quiet).status !== 0) {
    throw knitError('KNIT_E2014', `Could not download the project template of Knit ${version} (create-knit@${version}). Check your network and that the version exists: npm view create-knit versions.`)
  }
  return join(work, 'package', 'template', 'base')
}

function walkFiles(dir: string, base = dir): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name)
    return statSync(full).isDirectory() ? walkFiles(full, base) : [relative(base, full)]
  })
}

/** create-knit stores `.gitignore` as `_gitignore` (npm drops dotfiles named .gitignore). */
const templatePath = (path: string): string => path.replace(/(^|\/)_gitignore$/, '$1.gitignore').replace(/(^|\/)_env\.production\.example$/, '$1.env.production.example')

interface UpgradeReport {
  from: string
  to: string
  dryRun: boolean
  codemods: { title: string, version: string, files: string[] }[]
  template: { updated: string[], differs: string[], savedTo?: string }
  migration: { file: string | null, needsTerminal?: boolean }
  manual: string[]
}

export default defineCommand({
  meta: {
    name: 'upgrade',
    description: 'Upgrade Knit: bump the packages, run the codemods for breaking changes, update the template files Knit owns, generate the migration for Knit\'s tables, and list what is left to do by hand.',
  },
  args: {
    'version': { type: 'positional', required: false, description: 'Target version (default: the latest on npm)' },
    'dry-run': { type: 'boolean', description: 'Change nothing; report what would happen', default: false },
    'from': { type: 'string', description: 'The version the project was on, when the packages were already bumped by hand (e.g. 0.4.1); default: package.json#knit.template, else the installed version' },
    'force': { type: 'boolean', description: 'Run even with uncommitted changes', default: false },
    'json': { type: 'boolean', description: 'Print JSON: { from, to, codemods, template, migration, manual }', default: false },
    'resume-from': { type: 'string', description: 'Internal: continue an upgrade from this version with the new CLI' },
  },
  async run({ args }) {
    const project = resolveProject()
    const root = project.root
    const quiet = args.json
    const say = (message: string): void => {
      if (!quiet) consola.info(message)
    }
    if (existsSync(join(root, 'packages', 'core', 'package.json')) && existsSync(join(root, 'packages', 'cli', 'package.json'))) {
      throw knitError('KNIT_E2001', 'This is the Knit repository itself; `upgrade` is for projects that install @knit-framework/* from npm.')
    }

    // --- Second half: the new CLI, after the packages were bumped ---
    if (args['resume-from']) {
      const report = await finish(root, project.migrationsDir, args['resume-from'], { dryRun: args['dry-run'], quiet })
      print(report, quiet)
      return
    }

    // --- First half: check, bump, hand over ---
    if (!args.force && !args['dry-run']) {
      const status = spawnSync('git', ['status', '--porcelain'], { cwd: root, encoding: 'utf8' })
      if (status.status === 0 && status.stdout.trim()) {
        throw knitError('KNIT_E2013', 'There are uncommitted changes. Commit or stash them first, so the upgrade is one diff you can review and undo (or pass --force).')
      }
    }
    const installed = installedKnitVersion(project.appDir)
    if (!installed) throw knitError('KNIT_E1108', '@knit-framework/core is not installed in the app. Run `pnpm install` first.')
    // Where the project's files are: what --from says, or the template version create-knit and
    // earlier upgrades recorded (older than the installed packages when they were bumped by hand).
    const recorded = project.settings.template
    const from = typeof args.from === 'string' && args.from
      ? args.from.replace(/^v/, '')
      : recorded && compareVersions(recorded, installed) < 0 ? recorded : installed
    let to = typeof args.version === 'string' ? args.version.replace(/^v/, '') : undefined
    if (!to) {
      const latest = run('pnpm', ['view', '@knit-framework/core', 'version'], root, true)
      const published = latest.status === 0 ? latest.stdout.trim().split('\n').pop() : undefined
      if (!published) throw knitError('KNIT_E2014', 'Could not find the latest Knit version on npm (`pnpm view @knit-framework/core version` failed). Check your network, or pass a version: pnpm manage upgrade 0.6.0.')
      // Installed packages newer than npm's `latest` (bumped by hand to a pre-release or a local
      // build): upgrade the project to what is installed rather than "down" to latest.
      to = compareVersions(published, installed) < 0 ? installed : published
    }
    if (compareVersions(to, installed) < 0) throw knitError('KNIT_E2001', `Knit ${installed} is installed; ${to} is older. Downgrades are not supported.`)

    if (args['dry-run']) {
      // The codemods of the installed CLI are all a dry run can know about without installing.
      const report = await finish(root, project.migrationsDir, from, { dryRun: true, quiet, to })
      print(report, quiet)
      return
    }

    if (to !== installed) {
      say(`Upgrading Knit ${from} → ${to}`)
      const local = process.env.KNIT_UPGRADE_TARBALLS
      const specs = local
        ? readdirSync(local).filter(f => /^knit-framework-(core|cli)-.+\.tgz$/.test(f)).map(f => `@knit-framework/${f.replace(/^knit-framework-(core|cli)-.+$/, '$1')}@file:${join(local, f)}`)
        : ['@knit-framework/core', '@knit-framework/cli'].map(name => `${name}@^${to}`)
      if (run('pnpm', ['up', '-r', ...specs], root, quiet).status !== 0) throw knitError('KNIT_E2010', 'pnpm up failed (see above).')
    }
    else {
      say(from === installed ? `Knit ${installed} is installed; updating the project to match it.` : `Knit ${installed} is installed; updating the project from ${from}.`)
    }

    // Hand over to the CLI that was just installed: it knows this version's codemods and template.
    const resumed = spawnSync('pnpm', ['-s', 'manage', 'upgrade', '--resume-from', from, ...(quiet ? ['--json'] : [])], { cwd: root, stdio: 'inherit', shell })
    if (resumed.status !== 0) process.exitCode = resumed.status ?? 1
  },
})

async function finish(root: string, migrationsDir: string, from: string, options: { dryRun: boolean, quiet: boolean, to?: string }): Promise<UpgradeReport> {
  const to = options.to ?? installedKnitVersion(resolveProject().appDir) ?? from
  const steps = stepsBetween(from, to, UPGRADE_STEPS)
  const report: UpgradeReport = { from, to, dryRun: options.dryRun, codemods: [], template: { updated: [], differs: [] }, migration: { file: null }, manual: steps.flatMap(s => s.manual) }

  // Codemods.
  const files = new Map<string, string>()
  for (const path of projectFiles(root)) {
    const full = join(root, path)
    if (!existsSync(full) || statSync(full).size > 1_000_000) continue
    const text = readFileSync(full, 'utf8')
    if (!text.includes('\u0000')) files.set(path, text)
  }
  const { changed, applied } = runCodemods(steps, files)
  report.codemods = applied
  if (!options.dryRun) for (const [path, text] of changed) writeFileSync(join(root, path), text)

  // Template files.
  try {
    const template = fetchTemplate(to, options.quiet)
    const saveDir = join(root, '.knit', 'upgrade', to)
    for (const file of walkFiles(template)) {
      const path = templatePath(file.split('\\').join('/'))
      const ours = join(root, path)
      const theirs = readFileSync(join(template, file), 'utf8')
      const current = existsSync(ours) ? readFileSync(ours, 'utf8') : undefined
      if (current === theirs) continue
      if (OWNED_TEMPLATE_FILES.test(path)) {
        report.template.updated.push(path)
        if (!options.dryRun) {
          mkdirSync(dirname(ours), { recursive: true })
          writeFileSync(ours, theirs)
        }
      }
      else if (COMPARED_TEMPLATE_FILES.test(path) && current !== undefined) {
        report.template.differs.push(path)
        if (!options.dryRun) {
          mkdirSync(dirname(join(saveDir, path)), { recursive: true })
          cpSync(join(template, file), join(saveDir, path))
        }
      }
    }
    if (report.template.differs.length) report.template.savedTo = relative(root, saveDir)
    rmSync(dirname(dirname(dirname(template))), { recursive: true, force: true })
  }
  catch (error) {
    report.manual.push(`The template files were not updated: ${error instanceof Error ? error.message : String(error)}`)
  }

  // Knit's own tables.
  if (!options.dryRun) {
    const name = `knit_${to.replace(/\W/g, '_')}`
    const preview = spawnSync('pnpm', ['-s', 'manage', 'makemigrations', '--check', '--json'], { cwd: root, encoding: 'utf8', shell })
    let changes = false
    try {
      changes = (JSON.parse(preview.stdout) as { changes?: boolean }).changes === true
    }
    catch { /* no JSON: treat as no changes, and say so below if the command failed */ }
    if (changes) {
      const made = spawnSync('pnpm', ['-s', 'manage', 'makemigrations', '--name', name, '--json'], { cwd: root, encoding: 'utf8', shell })
      try {
        report.migration.file = (JSON.parse(made.stdout) as { created: string | null }).created
      }
      catch {
        report.migration.needsTerminal = true
        report.manual.push(`The schema changed and drizzle-kit needs to ask about a rename: run \`pnpm manage makemigrations --name ${name}\` in a terminal.`)
      }
    }
    else if (preview.status !== 0 && !preview.stdout.trim()) {
      report.manual.push('Could not check for schema changes: run `pnpm manage makemigrations --check`.')
    }

    // Remember which template version the project matches (the next upgrade compares against it).
    const pkgFile = join(root, 'package.json')
    const pkg = JSON.parse(readFileSync(pkgFile, 'utf8')) as { knit?: Record<string, unknown> }
    pkg.knit = { ...pkg.knit, template: to }
    writeFileSync(pkgFile, `${JSON.stringify(pkg, null, 2)}\n`)
  }

  report.manual.push('Run `pnpm typecheck`, `pnpm test` and `pnpm manage migrate`, then review the diff (`git diff`).')
  if (!report.dryRun) {
    // A running process keeps the old version's files: `knit_errors` then fails with "Cannot find module …/@knit-framework/cli@<old>/…".
    report.manual.push('Restart what is still running the old version: `pnpm dev`, `pnpm manage worker` and `pnpm manage mcp` (in your editor or agent, reconnect the `knit` MCP server).')
  }
  return report
}

function print(report: UpgradeReport, json: boolean): void {
  if (json) {
    console.log(JSON.stringify(report, null, 2))
    return
  }
  const verb = report.dryRun ? 'Would change' : 'Changed'
  consola.box(`Knit ${report.from} → ${report.to}${report.dryRun ? ' (dry run: nothing written)' : ''}`)
  for (const codemod of report.codemods) consola.success(`${codemod.title} (${codemod.version}): ${codemod.files.length} file(s)\n  ${codemod.files.join('\n  ')}`)
  if (!report.codemods.length) consola.info('No codemods apply.')
  if (report.template.updated.length) consola.success(`${verb} Knit's template files: ${report.template.updated.join(', ')}`)
  if (report.template.differs.length) {
    consola.warn(`Your copy differs from Knit ${report.to}'s template: ${report.template.differs.join(', ')}.${report.template.savedTo ? ` The new version's copies are in ${report.template.savedTo}/ to compare.` : ''}`)
  }
  if (report.migration.file) consola.success(`Created ${report.migration.file} for Knit's tables.`)
  if (report.manual.length) consola.info(`Left to do:\n${report.manual.map(m => `  - ${m}`).join('\n')}`)
}
