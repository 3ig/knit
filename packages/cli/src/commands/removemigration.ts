import { defineCommand } from 'citty'
import { consola } from 'consola'
import { relative } from 'pathe'
import { readMigrationState } from '../dev-bridge'
import { latestMigration, matchesMigration, removeLatestMigration } from '../migration-files'
import { loadProject } from '../project'

export default defineCommand({
  meta: {
    name: 'removemigration',
    description: 'Delete the newest migration if it has not been applied (undo a `makemigrations`).',
  },
  args: {
    name: { type: 'positional', description: 'Optional safety check: the newest migration\'s name or number, e.g. `0004`', required: false },
    force: { type: 'boolean', description: 'Skip the database check (the migration may be applied somewhere else)', default: false },
  },
  async run({ args }) {
    const project = await loadProject()
    const latest = latestMigration(project.migrationsDir)
    if (!latest) {
      consola.info('No migrations to remove.')
      return
    }
    if (args.name && !matchesMigration(latest, args.name)) {
      throw new Error(`Only the newest migration can be removed; that is ${latest}, not "${args.name}".`)
    }
    if (!args.force) {
      const { result } = await readMigrationState(project)
      if (result.migrations.find(m => m.name === latest)?.applied) {
        throw new Error(
          `${latest} is already applied to this database. Knit migrations only go forward: `
          + 'change the schema and run `pnpm manage makemigrations` to undo it with a new migration '
          + '(or, for a throwaway dev database, delete apps/web/.data and use --force).',
        )
      }
    }
    const { tag, removed } = removeLatestMigration(project.migrationsDir, args.name)
    for (const file of removed) consola.info(`Deleted ${relative(project.root, file)}`)
    consola.success(`Removed ${tag}. Edit the schema and run \`pnpm manage makemigrations\` again.`)
  },
})
