import { defineCommand } from 'citty'
import { DESCRIBE_SECTIONS, describeProject, isDescribeSection, selectSection, type DescribeSection, type ProjectDescription } from '../describe'
import { knitError } from '@knit-framework/core/errors'

type Block = { title: string, items: string[] }

/** The human-readable lines of each section. */
function blocks(d: ProjectDescription): Record<DescribeSection, Block[]> {
  const pending = d.migrations?.filter(m => !m.applied).length ?? 0
  return {
    apps: [{ title: 'Apps', items: d.apps.map(a => `${a.layer} (${a.path})${a.labels.length ? ` labels: ${a.labels.join(', ')}` : ''}${a.spa ? ' · SPA' : ''}`) }],
    models: [{ title: 'Models', items: d.models.map(m => `${m.export} → ${m.table} [${m.layer}] ${m.columns.map(c => c.key).join(', ')}${m.relations.length ? ` · with: ${m.relations.map(r => r.name).join(', ')}` : ''}${m.admin ? ' · admin' : ''}${modelFlags(m)}`) }],
    admin: [
      { title: 'Admin', items: d.admin.map(a => `${a.slug} (${a.table}) · ${a.group} / ${a.label}${a.listDisplay.length ? ` · list: ${a.listDisplay.join(', ')}` : ''}${a.ordering.length ? ` · order: ${a.ordering.join(', ')}` : ''}`) },
      { title: 'Admin pages', items: d.adminPages.map(p => `${p.path} · ${p.group} / ${p.label}${p.permission ? ` · ${p.permission}` : ''}`) },
      { title: 'Dashboard cards', items: d.dashboardCards.map(c => `${c.name} (${c.component})${c.permission ? ` · ${c.permission}` : ''}`) },
    ],
    resources: [{ title: 'Resources', items: d.resources.map(r => `${r.url} (${r.table}) · ${Object.entries(r.permissions).map(([a, p]) => `${a}: ${p}`).join(', ')} · ${r.pagination === 'cursor' ? 'cursor pages' : 'pages'} of ${r.perPage} · limit: ${r.rateLimit.read} reads, ${r.rateLimit.write} writes`) }],
    tasks: [{ title: 'Tasks', items: d.tasks.map(t => `${t.name}${t.schedule ? ` [${t.schedule}]` : ''}`) }],
    channels: [{ title: 'Channels', items: d.channels.map(c => c.name) }],
    routes: [
      { title: 'Pages', items: d.routes.pages.map(p => `${p.path}  (${p.file})`) },
      { title: 'API', items: d.routes.api.map(r => `${r.method.padEnd(6)} ${r.path}  (${r.file})`) },
      { title: 'Resource endpoints', items: d.routes.resources.map(r => `${r.method.padEnd(6)} ${r.path}  (${r.permission === undefined ? r.action : `${r.action}: ${r.permission}`})`) },
    ],
    commands: [{ title: 'Commands', items: d.commands.map(c => `${c.name}${c.description ? `  ${c.description}` : ''}`) }],
    migrations: [{
      title: d.migrations ? `Migrations (${d.migrations.length}${pending ? `, ${pending} pending` : ', all applied'})` : 'Migrations',
      items: d.migrations?.map(m => `${m.applied ? '[X]' : '[ ]'} ${m.name}`) ?? [],
    }],
    settings: [{ title: 'Settings', items: Object.entries(d.settings).map(([key, value]) => `${key} = ${value}`) }],
    warnings: [{ title: 'Warnings', items: d.warnings }],
  }
}

/** ` · soft delete (deletedAt) · history · search · policy: scope, change` for a model with those options. */
function modelFlags(model: ProjectDescription['models'][number]): string {
  const o = model.options
  if (!o) return ''
  return [
    o.softDelete ? `soft delete (${o.softDelete})` : '',
    o.history ? 'history' : '',
    o.search ? `search (${o.search})` : '',
    o.policy?.length ? `policy: ${o.policy.join(', ')}` : '',
  ].filter(Boolean).map(flag => ` · ${flag}`).join('')
}

function render(list: Block[]): string[] {
  return list.flatMap(b => b.items.length ? ['', `${b.title}:`, ...b.items.map(i => `  ${i}`)] : [])
}

function summary(d: ProjectDescription): string {
  const all = blocks(d)
  const lines = [`Knit ${d.knit.version} · app ${d.paths.app} · ${d.database.backend} (${d.database.location})`]
  for (const section of ['apps', 'models', 'resources', 'tasks', 'channels'] as const) lines.push(...render(all[section]))
  // Pages and API files; `routes` (or `--section routes`) also lists the resource endpoints.
  lines.push(...render(all.routes.slice(0, 2)))
  if (d.migrations) {
    const pending = d.migrations.filter(m => !m.applied).length
    lines.push('', `Migrations: ${d.migrations.length}${pending ? `, ${pending} pending` : ', all applied'}`)
  }
  lines.push(...render(all.warnings))
  lines.push('', 'Full details: pnpm manage describe --json')
  return lines.join('\n')
}

function sectionSummary(d: ProjectDescription, section: DescribeSection): string {
  const lines = render(blocks(d)[section]).slice(1)
  if (lines.length) return lines.join('\n')
  return section === 'migrations' && !d.migrations ? 'Migration status unavailable (see `describe --section warnings`).' : `No ${section}.`
}

export default defineCommand({
  meta: {
    name: 'describe',
    description: 'Describe the project: apps, models (columns, relations), admin, resources, tasks, channels, routes, commands, migrations.',
  },
  args: {
    json: { type: 'boolean', description: 'Print the full description as JSON (stable format, for agents and tools)', default: false },
    section: { type: 'string', description: `Only this part: ${DESCRIBE_SECTIONS.join(', ')}` },
    migrations: { type: 'boolean', description: 'Include migration status (default true; --no-migrations skips the database)', default: true },
  },
  async run({ args }) {
    const section = args.section
    if (section !== undefined && !isDescribeSection(section)) {
      throw knitError('KNIT_E2001', `Unknown section "${section}". Sections: ${DESCRIBE_SECTIONS.join(', ')}.`)
    }
    // Only the full document and the sections that report on it need the database.
    const migrations = args.migrations && (section === undefined || section === 'migrations' || section === 'warnings')
    const description = await describeProject({ migrations })
    if (section === undefined) {
      console.log(args.json ? JSON.stringify(description, null, 2) : summary(description))
      return
    }
    console.log(args.json ? JSON.stringify(selectSection(description, section), null, 2) : sectionSummary(description, section))
  },
})
