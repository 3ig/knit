import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { adminConfigProblems, getAdminModels } from '@knit-framework/core/admin'
import { configureLogger } from '@knit-framework/core/logger'
import { DatabaseLockedError } from '@knit-framework/core/db'
import { loadNuxtConfig } from '@nuxt/kit'
import { defineCommand } from 'citty'
import { consola } from 'consola'
import { join, relative, resolve } from 'pathe'
import { describeProjectDatabase, schemaProblems } from '../database'
import { readMigrationState } from '../dev-bridge'
import { runDeployChecks } from '../deploy-checks'
import { loadProject } from '../project'

type Level = 'ok' | 'warn' | 'error'

const ICON: Record<Level, string> = { ok: '✔', warn: '⚠', error: '✖' }

export default defineCommand({
  meta: {
    name: 'check',
    description: 'Inspect the project for common problems. --deploy adds production checks.',
  },
  args: {
    deploy: { type: 'boolean', description: 'Also check production settings', default: false },
    json: { type: 'boolean', description: 'Print JSON: { results: [{ level, message, hint }], errors, warnings } (exit code unchanged)', default: false },
  },
  async run({ args }) {
    const results: { level: Level, message: string, hint?: string }[] = []
    const report = (level: Level, message: string, hint?: string): void => {
      results.push({ level, message, hint })
    }

    const [major] = process.versions.node.split('.').map(Number)
    if ((major ?? 0) >= 22) report('ok', `Node ${process.versions.node}`)
    else report('error', `Node ${process.versions.node} is too old`, 'Install Node 22 or newer.')

    const project = await loadProject()
    report('ok', `App ${relative(project.root, project.appDir)} · layers: ${project.schemas.map(s => s.layer).join(', ')}`)
    report('ok', `Database: ${describeProjectDatabase(project)}`)
    // Layers in the layers folder that the app doesn't extend (e.g. after `startapp --no-install`).
    const extended = new Set(project.layers.map(l => resolve(l.rootDir)))
    const stray = existsSync(project.layersDir)
      ? readdirSync(project.layersDir, { withFileTypes: true })
          .filter(d => d.isDirectory() && existsSync(join(project.layersDir, d.name, 'nuxt.config.ts')))
          .map(d => join(project.layersDir, d.name))
          .filter(dir => !extended.has(resolve(dir)))
      : []
    for (const dir of stray) {
      const rel = relative(project.appDir, dir)
      report('warn', `${relative(project.root, dir)} is not in the app's extends`, `Add '${rel}' to extends in ${relative(project.root, join(project.appDir, 'nuxt.config.ts'))}, or delete the folder.`)
    }

    // Names from before 0.4 (see docs/upgrading.md): they are silently ignored now, so say so.
    const legacyEnv = Object.keys(process.env).filter(k => /^NUXT_FRAMEWORK_|^FRAMEWORK_(SUPERUSER|NEW)_PASSWORD$/.test(k))
    if (legacyEnv.length) {
      report('error', `Environment variables with the pre-0.4 name are ignored: ${legacyEnv.join(', ')}`, 'Rename them: NUXT_FRAMEWORK_* → NUXT_KNIT_*, FRAMEWORK_*_PASSWORD → KNIT_*_PASSWORD (docs/upgrading.md).')
    }
    try {
      const rootPkg = JSON.parse(readFileSync(join(project.root, 'package.json'), 'utf8')) as Record<string, unknown>
      if ('framework' in rootPkg && !('knit' in rootPkg)) {
        report('error', 'package.json still has a "framework" settings key', 'Rename it to "knit" (docs/upgrading.md).')
      }
    }
    catch {
      // No readable root package.json: nothing to check.
    }

    // One Knit version everywhere: the CLI, and @knit-framework/core as the app and each layer resolve it.
    const knitVersions = new Map<string, string[]>()
    const note = (version: string | undefined, who: string): void => {
      if (!version) return
      knitVersions.set(version, [...(knitVersions.get(version) ?? []), who])
    }
    const versionOf = (pkg: string, from: string): string | undefined => {
      try {
        const path = createRequire(join(from, 'package.json')).resolve(`${pkg}/package.json`)
        return (JSON.parse(readFileSync(path, 'utf8')) as { version?: string }).version
      }
      catch {
        return undefined
      }
    }
    note(versionOf('@knit-framework/cli', project.root), '@knit-framework/cli')
    for (const layer of project.layers) {
      if (layer.rootDir.split(/[\\/]/).includes('node_modules')) continue
      note(versionOf('@knit-framework/core', layer.rootDir), `@knit-framework/core in ${relative(project.root, layer.rootDir) || '.'}`)
    }
    if (knitVersions.size > 1) {
      report('warn', `Knit versions differ: ${[...knitVersions].map(([v, who]) => `${v} (${who.join(', ')})`).join('; ')}`, 'Run `pnpm up "@knit-framework/*" --latest` so every package uses the same version (docs/upgrading.md).')
    }
    else if (knitVersions.size === 1) {
      report('ok', `Knit ${[...knitVersions.keys()][0]}`)
    }

    const problems = await schemaProblems(project)
    if (problems.length) for (const p of problems) report('error', p)
    else report('ok', `Schema: ${project.schemas.length} layer(s), app labels ${project.schemas.flatMap(s => s.apps).join(', ')}`)

    // Import every admin.ts (registerAdminModel's own warnings are silenced; they're reported here).
    configureLogger({ level: 'error', format: 'pretty' })
    for (const admin of project.admins) await import(pathToFileURL(admin.adminPath).href)
    let adminErrors = 0
    for (const model of getAdminModels()) {
      for (const problem of adminConfigProblems(model.table, model.config)) {
        adminErrors++
        report('error', `Admin "${model.slug}": ${problem}`)
      }
    }
    if (!adminErrors) {
      report(
        project.admins.length ? 'ok' : 'warn',
        `Admin registrations: ${project.admins.map(a => a.layer).join(', ') || 'none'} (${getAdminModels().length} models)`,
        project.admins.length ? undefined : 'Add an admin.ts with registerAdminModel() to a layer.',
      )
    }

    const appVue = join(project.appDir, 'app', 'app.vue')
    if (existsSync(appVue) && !readFileSync(appVue, 'utf8').includes('NuxtLayout')) {
      report('error', 'app/app.vue does not render <NuxtLayout>', 'Wrap it: <UApp><NuxtLayout><NuxtPage /></NuxtLayout></UApp>')
    }
    else {
      report('ok', 'app.vue renders layouts')
    }

    if (args.deploy) {
      // The deploy checks below report on the secret (length, not the dev default) themselves.
      const options = await loadNuxtConfig({ cwd: project.appDir })
      runDeployChecks(options.runtimeConfig as unknown as Record<string, unknown>, report)
    }
    else if (process.env.NUXT_BETTER_AUTH_SECRET) {
      report('ok', 'NUXT_BETTER_AUTH_SECRET is set')
    }
    else {
      report('warn', 'NUXT_BETTER_AUTH_SECRET is not set', 'Fine for development; required in production (see apps/web/.env.example).')
    }

    try {
      const { result, via } = await readMigrationState(project)
      const { migrations } = result
      const pending = migrations.filter(m => !m.applied).length
      const suffix = via === 'dev server' ? ' (via the dev server)' : ''
      if (!migrations.length) report('warn', 'No migrations yet', 'Run `pnpm manage makemigrations`.')
      else if (pending) report('warn', `${pending} pending migration(s)${suffix}`, 'Run `pnpm manage migrate` (it works while `pnpm dev` runs).')
      else report('ok', `Migrations up to date (${migrations.length})${suffix}`)

      if (result.hasAdminUser === true) report('ok', 'An admin user exists')
      else if (result.hasAdminUser === false) report('warn', 'No admin user yet', 'Open /admin in `pnpm dev` to create one, or run `pnpm manage createsuperuser`.')
    }
    catch (error) {
      if (!(error instanceof DatabaseLockedError)) throw error
      report('warn', 'Database checks skipped: another process is using the database', 'Stop it (or start `pnpm dev`, which `manage` can talk to) to run them.')
    }

    const errors = results.filter(r => r.level === 'error').length
    const warnings = results.filter(r => r.level === 'warn').length
    if (args.json) {
      console.log(JSON.stringify({ results, errors, warnings }, null, 2))
      if (errors) process.exitCode = 1
      return
    }
    for (const r of results) {
      console.log(` ${ICON[r.level]} ${r.message}${r.hint ? `\n     → ${r.hint}` : ''}`)
    }
    if (errors) {
      consola.error(`${errors} error(s), ${warnings} warning(s).`)
      process.exitCode = 1
    }
    else {
      consola.success(warnings ? `No errors (${warnings} warning(s)).` : 'System check identified no issues.')
    }
  },
})
