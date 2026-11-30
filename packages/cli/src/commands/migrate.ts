import { defineCommand } from 'citty'
import { consola } from 'consola'
import { existsSync } from 'node:fs'
import { join, relative } from 'pathe'
import { runDrizzleKit } from '../drizzle'
import { assertDatabaseFree } from '../lock'
import { loadProject } from '../project'

export default defineCommand({
  meta: {
    name: 'migrate',
    description: 'Apply pending migrations to the PGlite database (drizzle-kit migrate).',
  },
  async run() {
    const project = await loadProject()
    if (!existsSync(join(project.migrationsDir, 'meta', '_journal.json'))) {
      consola.warn('No migrations found. Run `pnpm manage makemigrations` first.')
      return
    }
    assertDatabaseFree(project.dataDir)
    consola.info(`Database: ${relative(project.root, project.dataDir)}`)

    const code = await runDrizzleKit(project, ['migrate'])
    if (code !== 0) throw new Error(`drizzle-kit migrate exited with code ${code}`)
    consola.success('Migrations applied.')
  },
})
