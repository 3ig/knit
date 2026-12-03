import { cpSync, existsSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { defineCommand } from 'citty'
import { consola } from 'consola'
import { join, relative } from 'pathe'
import { loadMergedSchema } from '../database'
import { DrizzleKitNeedsTerminalError, runDrizzleKit } from '../drizzle'
import type { LoadedProject } from '../project'
import { loadProject } from '../project'
import { knitError } from '@knit-framework/core/errors'

/**
 * Generates into a scratch copy of the migrations folder and returns the SQL that `makemigrations`
 * would write (empty when the schema matches the migrations). Nothing in the real folder changes.
 */
async function previewMigration(project: LoadedProject, name: string | undefined): Promise<{ file: string, sql: string }[]> {
  const scratch = join(project.appDir, '.knit', 'migrations-preview')
  rmSync(scratch, { recursive: true, force: true })
  if (existsSync(project.migrationsDir)) cpSync(project.migrationsDir, scratch, { recursive: true })
  const before = new Set(existsSync(scratch) ? readdirSync(scratch) : [])
  try {
    const args = ['generate', ...(name ? ['--name', name] : [])]
    const code = await runDrizzleKit(project, args, { out: scratch, fileName: 'drizzle.preview.config.ts', quiet: true })
    if (code !== 0) throw knitError('KNIT_E1207', `drizzle-kit generate exited with code ${code}`)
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
    'name': { type: 'string', description: 'Migration name, e.g. `add_post_tags`' },
    'empty': { type: 'boolean', description: 'Create an empty migration for custom SQL', default: false },
    'check': { type: 'boolean', description: 'Write nothing; exit 1 if the schema has changes without a migration (for CI)', default: false },
    'dry-run': { type: 'boolean', description: 'Write nothing; print the SQL that would be generated', default: false },
    'json': { type: 'boolean', description: 'Print JSON: { created, sql }; --check: { changes, sql? }; --dry-run: { changes, files: [{ file, sql }] }', default: false },
  },
  async run({ args }) {
    const project = await loadProject()
    const json = args.json
    const print = (value: unknown): void => console.log(JSON.stringify(value, null, 2))
    /** A migration file as it is (or would be) named, relative to the project root. */
    const fileName = (file: string): string => relative(project.root, join(project.migrationsDir, file))
    if (!json) {
      consola.info(`Layers: ${project.schemas.map(s => s.layer).join(', ')}`)
      consola.info(`Migrations: ${relative(project.root, project.migrationsDir)}`)
    }
    // Same checks as the server: never write a migration for a schema that won't start.
    await loadMergedSchema(project)

    if (args.check || args['dry-run']) {
      if (args.empty) throw knitError('KNIT_E2001', '--empty cannot be combined with --check or --dry-run.')
      let pending: { file: string, sql: string }[]
      try {
        pending = await previewMigration(project, args.name)
      }
      catch (error) {
        // A rename question means there are changes; --check only needs to know that.
        if (!(error instanceof DrizzleKitNeedsTerminalError) || !args.check) throw error
        consola.error('The schema has changes without a migration (drizzle-kit would ask about a rename).')
        if (json) print(args['dry-run'] ? { changes: true, files: [] } : { changes: true })
        process.exitCode = 1
        return
      }
      if (json) {
        const files = pending.map(({ file, sql }) => ({ file: fileName(file), sql }))
        if (args['dry-run']) print({ changes: files.length > 0, files })
        else print({ changes: files.length > 0, ...(files.length ? { sql: files.map(f => f.sql).join('\n') } : {}) })
        if (args.check && files.length) process.exitCode = 1
        return
      }
      if (!pending.length) {
        consola.success('No changes: the migrations match the schema.')
        return
      }
      if (args['dry-run']) {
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

    if (json) {
      // Quiet: drizzle-kit's report stays off stdout; the new file is found by comparing the folder.
      const sqlFiles = (): string[] => existsSync(project.migrationsDir) ? readdirSync(project.migrationsDir).filter(f => f.endsWith('.sql')) : []
      const before = new Set(sqlFiles())
      const quietCode = await runDrizzleKit(project, kitArgs, { quiet: true })
      if (quietCode !== 0) throw knitError('KNIT_E1207', `drizzle-kit generate exited with code ${quietCode}. Run \`pnpm manage makemigrations\` without --json to see its output.`)
      const created = sqlFiles().filter(f => !before.has(f)).sort().at(-1)
      print(created === undefined
        ? { created: null, sql: null }
        : { created: fileName(created), sql: readFileSync(join(project.migrationsDir, created), 'utf8') })
      return
    }

    const code = await runDrizzleKit(project, kitArgs)
    if (code !== 0) throw knitError('KNIT_E1207', `drizzle-kit generate exited with code ${code}`)
  },
})
