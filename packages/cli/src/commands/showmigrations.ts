import { defineCommand } from 'citty'
import { consola } from 'consola'
import { relative } from 'pathe'
import { readMigrationState } from '../dev-bridge'
import { loadProject } from '../project'

export default defineCommand({
  meta: {
    name: 'showmigrations',
    description: 'List migrations and whether each has been applied ([X] applied, [ ] pending).',
  },
  args: {
    json: { type: 'boolean', description: 'Print JSON: { migrations: [{ name, when, applied }], via }', default: false },
  },
  async run({ args }) {
    const project = await loadProject()
    const { result, via } = await readMigrationState(project)
    const entries = result.migrations
    if (args.json) {
      console.log(JSON.stringify({ migrations: entries, via }, null, 2))
      return
    }
    if (!entries.length) {
      consola.info(`No migrations in ${relative(project.root, project.migrationsDir)}. Run \`pnpm manage makemigrations\`.`)
      return
    }
    for (const e of entries) console.log(` ${e.applied ? '[X]' : '[ ]'} ${e.name}`)
    if (via === 'dev server') consola.info('Read through the running dev server.')
    const pending = entries.filter(e => !e.applied).length
    if (pending) consola.info(`${pending} pending. Run \`pnpm manage migrate\` (\`pnpm dev\` also applies them when it starts).`)
  },
})
