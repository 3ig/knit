import { migrationStatus } from '@framework/core/migrations'
import { defineCommand } from 'citty'
import { consola } from 'consola'
import { relative } from 'pathe'
import { closeProjectDatabase, openProjectDatabase } from '../database'
import { loadProject } from '../project'

export default defineCommand({
  meta: {
    name: 'showmigrations',
    description: 'List migrations and whether each has been applied ([X] applied, [ ] pending).',
  },
  async run() {
    const project = await loadProject()
    const { db } = await openProjectDatabase(project)
    try {
      const entries = await migrationStatus(db, project.migrationsDir)
      if (!entries.length) {
        consola.info(`No migrations in ${relative(project.root, project.migrationsDir)}. Run \`pnpm manage makemigrations\`.`)
        return
      }
      for (const e of entries) console.log(` ${e.applied ? '[X]' : '[ ]'} ${e.name}`)
      const pending = entries.filter(e => !e.applied).length
      if (pending) consola.info(`${pending} pending. Run \`pnpm manage migrate\` (\`pnpm dev\` also applies them automatically).`)
    }
    finally {
      await closeProjectDatabase(db)
    }
  },
})
