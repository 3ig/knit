import { existsSync, readFileSync } from 'node:fs'
import { hasAdminUser, authTablesExist } from '@framework/core/setup'
import { DatabaseLockedError } from '@framework/core/db'
import { migrationStatus } from '@framework/core/migrations'
import { loadNuxtConfig } from '@nuxt/kit'
import { defineCommand } from 'citty'
import { consola } from 'consola'
import { join, relative } from 'pathe'
import { closeProjectDatabase, describeProjectDatabase, openProjectDatabase } from '../database'
import { runDeployChecks } from '../deploy-checks'
import { loadProject } from '../project'

type Level = 'ok' | 'warn' | 'error'

const ICON: Record<Level, string> = { ok: '✔', warn: '⚠', error: '✖' }

export default defineCommand({
  meta: {
    name: 'check',
    description: 'Inspect the project for common problems (Django: `manage.py check`). --deploy adds production checks.',
  },
  args: {
    deploy: { type: 'boolean', description: 'Also check production settings (Django: `check --deploy`)', default: false },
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
    report(
      project.admins.length ? 'ok' : 'warn',
      `Admin registrations: ${project.admins.map(a => a.layer).join(', ') || 'none'}`,
      project.admins.length ? undefined : 'Add an admin.ts with registerAdminModel() to a layer.',
    )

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
      const { db } = await openProjectDatabase(project)
      try {
        const migrations = await migrationStatus(db, project.migrationsDir)
        const pending = migrations.filter(m => !m.applied).length
        if (!migrations.length) report('warn', 'No migrations yet', 'Run `pnpm manage makemigrations`.')
        else if (pending) report('warn', `${pending} pending migration(s)`, 'Run `pnpm manage migrate` (or just `pnpm dev`, which applies them).')
        else report('ok', `Migrations up to date (${migrations.length})`)

        if (await authTablesExist(db)) {
          if (await hasAdminUser(db)) report('ok', 'An admin user exists')
          else report('warn', 'No admin user yet', 'Open /admin in `pnpm dev` to create one, or run `pnpm manage createsuperuser`.')
        }
      }
      finally {
        await closeProjectDatabase(db)
      }
    }
    catch (error) {
      if (!(error instanceof DatabaseLockedError)) throw error
      report('warn', 'Database checks skipped: the dev server is using the database', 'Stop `pnpm dev` to run them.')
    }

    for (const r of results) {
      console.log(` ${ICON[r.level]} ${r.message}${r.hint ? `\n     → ${r.hint}` : ''}`)
    }
    const errors = results.filter(r => r.level === 'error').length
    const warnings = results.filter(r => r.level === 'warn').length
    if (errors) {
      consola.error(`${errors} error(s), ${warnings} warning(s).`)
      process.exitCode = 1
    }
    else {
      consola.success(warnings ? `No errors (${warnings} warning(s)).` : 'System check identified no issues.')
    }
  },
})
