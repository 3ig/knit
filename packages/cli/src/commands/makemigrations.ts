import { cpSync, existsSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { defineCommand } from 'citty'
import { consola } from 'consola'
import { join, relative } from 'pathe'
import { loadMergedSchema } from '../database'
import { DrizzleKitNeedsTerminalError, runDrizzleKit } from '../drizzle'
import type { LoadedProject } from '../project'
import { loadProject } from '../project'

/**
 * Generates into a scratch copy of the migrations folder and returns the SQL that `makemigrations`
 * would write (empty when the schema matches the migrations). Nothing in the real folder changes.
 */
async function previewMigration(project: LoadedProject, name: string | undefined): Promise<{ file: string, sql: string }[]> {
  const scratch = join(project.appDir, '.framework', 'migrations-preview')
  rmSync(scratch, { recursive: true, force: true })
  if (existsSync(project.migrationsDir)) cpSync(project.migrationsDir, scratch, { recursive: true })
  const before = new Set(existsSync(scratch) ? readdirSync(scratch) : [])
  try {
    const args = ['generate', ...(name ? ['--name', name] : [])]
    const code = await runDrizzleKit(project, args, { out: scratch, fileName: 'drizzle.preview.config.ts', quiet: true })
    if (code !== 0) throw new Error(`drizzle-kit generate exited with code ${code}`)
    return readdirSync(scratch)
      .filter(f => f.endsWith('.sql') && !before.has(f))
      .map(file => ({ file, sql: readFileSync(join(scratch, file), 'utf8') }))
  }
  finally {
    rmSync(scratch, { recursive: true, force: true })
  }
}

export default defineCommand({
  meta: {
    name: 'makemigrations',
    description: 'Diff all layer schemas against existing migrations and generate new SQL (drizzle-kit generate).',
  },
  args: {
    name: { type: 'string', description: 'Migration name, e.g. `add_post_tags`' },
    empty: { type: 'boolean', description: 'Create an empty migration for custom SQL', default: false },
    check: { type: 'boolean', description: 'Write nothing; exit 1 if the schema has changes without a migration (for CI)', default: false },
    dryRun: { type: 'boolean', alias: 'dry-run', description: 'Write nothing; print the SQL that would be generated', default: false },
  },
  async run({ args }) {
    const project = await loadProject()
    consola.info(`Layers: ${project.schemas.map(s => s.layer).join(', ')}`)
    consola.info(`Migrations: ${relative(project.root, project.migrationsDir)}`)
    // Same checks as the server: never write a migration for a schema that won't start.
    await loadMergedSchema(project)

    if (args.check || args.dryRun) {
      if (args.empty) throw new Error('--empty cannot be combined with --check or --dry-run.')
      let pending: { file: string, sql: string }[]
      try {
        pending = await previewMigration(project, args.name)
      }
      catch (error) {
        // A rename question means there are changes; --check only needs to know that.
        if (!(error instanceof DrizzleKitNeedsTerminalError) || !args.check) throw error
        consola.error('The schema has changes without a migration (drizzle-kit would ask about a rename).')
        process.exitCode = 1
        return
      }
      if (!pending.length) {
        consola.success('No changes: the migrations match the schema.')
        return
      }
      if (args.dryRun) {
        for (const { file, sql } of pending) console.log(`\n-- ${file}\n${sql.trim()}\n`)
      }
      if (args.check) {
        consola.error('The schema has changes without a migration. Run `pnpm manage makemigrations`.')
        process.exitCode = 1
      }
      else {
        consola.info('Dry run: nothing was written. Run without --dry-run to create this migration.')
      }
      return
    }

    const kitArgs = ['generate']
    if (args.name) kitArgs.push('--name', args.name)
    if (args.empty) kitArgs.push('--custom')

    const code = await runDrizzleKit(project, kitArgs)
    if (code !== 0) throw new Error(`drizzle-kit generate exited with code ${code}`)
  },
})
