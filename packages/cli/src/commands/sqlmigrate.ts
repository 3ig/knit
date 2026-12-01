import { readMigrationSql } from '@knit-framework/core/migrations'
import { defineCommand } from 'citty'
import { loadProject } from '../project'

export default defineCommand({
  meta: {
    name: 'sqlmigrate',
    description: 'Print the SQL of a migration. Accepts the full name or its number, e.g. 0000.',
  },
  args: {
    name: { type: 'positional', description: 'Migration name, e.g. `0000_initial` or `0000`', required: true },
    json: { type: 'boolean', description: 'Print JSON: { name, statements }', default: false },
  },
  async run({ args }) {
    const project = await loadProject()
    const { name, statements } = readMigrationSql(project.migrationsDir, args.name)
    if (args.json) {
      console.log(JSON.stringify({ name, statements }, null, 2))
      return
    }
    // drizzle applies each migration inside one transaction.
    console.log([`-- ${name}`, 'BEGIN;', ...statements, 'COMMIT;'].join('\n'))
  },
})
