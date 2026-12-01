import { readMigrationSql } from '@knit-framework/core/migrations'
import { defineCommand } from 'citty'
import { consola } from 'consola'
import { existsSync } from 'node:fs'
import { join } from 'pathe'
import { describeProjectDatabase } from '../database'
import { applyPendingMigrations, readMigrationState } from '../dev-bridge'
import { loadProject } from '../project'

/**
 * Runs `run` with everything written to stdout sent to stderr instead, so a `--json` command can
 * print exactly one JSON document afterwards (migrations, seeds and tasks may log on their own).
 */
export async function withStdoutOnStderr<T>(run: () => Promise<T>): Promise<T> {
  const original = process.stdout.write
  process.stdout.write = process.stderr.write.bind(process.stderr) as typeof process.stdout.write
  try {
    return await run()
  }
  finally {
    process.stdout.write = original
  }
}

export default defineCommand({
  meta: {
    name: 'migrate',
    description: 'Apply pending migrations (one transaction; locked on Postgres; through `pnpm dev` when it holds PGlite).',
  },
  args: {
    plan: { type: 'boolean', description: 'List the pending migrations and their statements; apply nothing', default: false },
    json: { type: 'boolean', description: 'Print JSON: { applied, via }; with --plan: { pending: [{ name, statements }], via }', default: false },
  },
  async run({ args }) {
    const project = await loadProject()
    const hasMigrations = existsSync(join(project.migrationsDir, 'meta', '_journal.json'))
    if (args.json) {
      if (args.plan) {
        if (!hasMigrations) {
          console.log(JSON.stringify({ pending: [], via: 'database' }, null, 2))
          return
        }
        const { result, via } = await withStdoutOnStderr(() => readMigrationState(project))
        const pending = result.migrations.filter(m => !m.applied).map(m => readMigrationSql(project.migrationsDir, m.name))
        console.log(JSON.stringify({ pending, via }, null, 2))
        return
      }
      if (!hasMigrations) {
        console.log(JSON.stringify({ applied: [], via: 'database' }, null, 2))
        return
      }
      const { result, via } = await withStdoutOnStderr(() => applyPendingMigrations(project))
      console.log(JSON.stringify({ applied: result.applied, via }, null, 2))
      return
    }
    if (!hasMigrations) {
      consola.warn('No migrations found. Run `pnpm manage makemigrations` first.')
      return
    }
    consola.info(`Database: ${describeProjectDatabase(project)}`)

    if (args.plan) {
      const { result, via } = await readMigrationState(project)
      const pending = result.migrations.filter(m => !m.applied)
      if (!pending.length) {
        consola.success('No migrations to apply.')
        return
      }
      consola.info(`Planned (${pending.length})${via === 'dev server' ? ', as seen by the running dev server' : ''}:`)
      for (const m of pending) {
        const { statements } = readMigrationSql(project.migrationsDir, m.name)
        console.log(`  ${m.name}`)
        for (const s of statements) console.log(`    ${s.split('\n')[0]!.slice(0, 100)}${s.includes('\n') ? ' …' : ''}`)
      }
      consola.info('Full SQL: `pnpm manage sqlmigrate <name>`.')
      return
    }

    const { result, via } = await applyPendingMigrations(project)
    const where = via === 'dev server' ? ' (through the running dev server)' : ''
    if (!result.applied.length) consola.success(`No migrations to apply${where}.`)
    else consola.success(`Applied ${result.applied.length} migration(s)${where}: ${result.applied.join(', ')}`)
  },
})
