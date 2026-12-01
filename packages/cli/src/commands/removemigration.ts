import { defineCommand } from 'citty'
import { consola } from 'consola'
import { relative } from 'pathe'
import { readMigrationState } from '../dev-bridge'
import { latestMigration, matchesMigration, removeLatestMigration } from '../migration-files'
import { loadProject } from '../project'
import { withStdoutOnStderr } from './migrate'
import { knitError } from '@knit-framework/core/errors'

export default defineCommand({
  meta: {
    name: 'removemigration',
    description: 'Delete the newest migration if it has not been applied (undo a `makemigrations`).',
  },
  args: {
    name: { type: 'positional', description: 'Optional safety check: the newest migration\'s name or number, e.g. `0004`', required: false },
    force: { type: 'boolean', description: 'Skip the database check (the migration may be applied somewhere else)', default: false },
    json: { type: 'boolean', description: 'Print JSON: { removed, files } (removed is null when there are no migrations)', default: false },
  },
  async run({ args }) {
    const project = await loadProject()
    const latest = latestMigration(project.migrationsDir)
    if (!latest) {
      if (args.json) console.log(JSON.stringify({ removed: null, files: [] }, null, 2))
      else consola.info('No migrations to remove.')
      return
    }
    if (args.name && !matchesMigration(latest, args.name)) {
      throw knitError('KNIT_E1204', `Only the newest migration can be removed; that is ${latest}, not "${args.name}".`)
    }
    if (!args.force) {
      const { result } = await withStdoutOnStderr(() => readMigrationState(project))
      if (result.migrations.find(m => m.name === latest)?.applied) {
        throw knitError('KNIT_E1205',
          `${latest} is already applied to this database. Knit migrations only go forward: `
          + 'change the schema and run `pnpm manage makemigrations` to undo it with a new migration '
          + '(or, for a throwaway dev database, delete apps/web/.data and use --force).',
        )
      }
    }
    const { tag, removed } = removeLatestMigration(project.migrationsDir, args.name)
    if (args.json) {
      console.log(JSON.stringify({ removed: tag, files: removed.map(file => relative(project.root, file)) }, null, 2))
      return
    }
    for (const file of removed) consola.info(`Deleted ${relative(project.root, file)}`)
    consola.success(`Removed ${tag}. Edit the schema and run \`pnpm manage makemigrations\` again.`)
  },
})
