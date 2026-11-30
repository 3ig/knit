import { defineCommand } from 'citty'
import { consola } from 'consola'
import { relative } from 'pathe'
import { runDrizzleKit } from '../drizzle'
import { loadProject } from '../project'

export default defineCommand({
  meta: {
    name: 'makemigrations',
    description: 'Diff all layer schemas against existing migrations and generate new SQL (drizzle-kit generate).',
  },
  args: {
    name: { type: 'string', description: 'Migration name, e.g. `add_post_tags`' },
    empty: { type: 'boolean', description: 'Create an empty migration for custom SQL', default: false },
  },
  async run({ args }) {
    const project = await loadProject()
    consola.info(`Layers: ${project.schemas.map(s => s.layer).join(', ')}`)
    consola.info(`Migrations: ${relative(project.root, project.migrationsDir)}`)

    const kitArgs = ['generate']
    if (args.name) kitArgs.push('--name', args.name)
    if (args.empty) kitArgs.push('--custom')

    const code = await runDrizzleKit(project, kitArgs)
    if (code !== 0) throw new Error(`drizzle-kit generate exited with code ${code}`)
  },
})
