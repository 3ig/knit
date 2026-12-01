import { defineCommand } from 'citty'
import { describeProject, type ProjectDescription } from '../describe'

function summary(d: ProjectDescription): string {
  const lines: string[] = []
  const section = (title: string, items: string[]): void => {
    if (!items.length) return
    lines.push('', `${title}:`, ...items.map(i => `  ${i}`))
  }
  lines.push(`Knit ${d.knit.version} · app ${d.paths.app} · ${d.database.backend} (${d.database.location})`)
  section('Apps', d.apps.map(a => `${a.layer} (${a.path})${a.labels.length ? ` labels: ${a.labels.join(', ')}` : ''}${a.spa ? ' · SPA' : ''}`))
  section('Models', d.models.map(m => `${m.export} → ${m.table} [${m.layer}] ${m.columns.map(c => c.key).join(', ')}${m.relations.length ? ` · with: ${m.relations.map(r => r.name).join(', ')}` : ''}${m.admin ? ' · admin' : ''}`))
  section('Resources', d.resources.map(r => `${r.url} (${r.table}) · ${Object.entries(r.permissions).map(([a, p]) => `${a}: ${p}`).join(', ')}`))
  section('Tasks', d.tasks.map(t => `${t.name}${t.schedule ? ` [${t.schedule}]` : ''}`))
  section('Channels', d.channels.map(c => c.name))
  section('Pages', d.routes.pages.map(p => `${p.path}  (${p.file})`))
  section('API', d.routes.api.map(r => `${r.method.padEnd(6)} ${r.path}  (${r.file})`))
  if (d.migrations) {
    const pending = d.migrations.filter(m => !m.applied).length
    lines.push('', `Migrations: ${d.migrations.length}${pending ? `, ${pending} pending` : ', all applied'}`)
  }
  section('Warnings', d.warnings)
  lines.push('', 'Full details: pnpm manage describe --json')
  return lines.join('\n')
}

export default defineCommand({
  meta: {
    name: 'describe',
    description: 'Describe the project: apps, models (columns, relations), admin, resources, tasks, channels, routes, commands, migrations.',
  },
  args: {
    json: { type: 'boolean', description: 'Print the full description as JSON (stable format, for agents and tools)', default: false },
    migrations: { type: 'boolean', description: 'Include migration status (default true; --no-migrations skips the database)', default: true },
  },
  async run({ args }) {
    const description = await describeProject({ migrations: args.migrations })
    console.log(args.json ? JSON.stringify(description, null, 2) : summary(description))
  },
})
