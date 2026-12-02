import { defineCommand } from 'citty'
import { describeProject, type ProjectDescription } from '../describe'
import { knitError } from '@knit-framework/core/errors'

type Routes = ProjectDescription['routes']

export const ROUTE_KINDS = ['pages', 'api', 'resources'] as const
export type RouteKind = (typeof ROUTE_KINDS)[number]

export function isRouteKind(value: string): value is RouteKind {
  return (ROUTE_KINDS as readonly string[]).includes(value)
}

/** All three lists, or only `kind` (the other keys are left out). */
export function selectRoutes(routes: Routes, kind?: RouteKind): Partial<Routes> {
  if (kind === undefined) return { pages: routes.pages, api: routes.api, resources: routes.resources }
  if (kind === 'pages') return { pages: routes.pages }
  if (kind === 'api') return { api: routes.api }
  return { resources: routes.resources }
}

/** `GET    /api/r/posts  (list: public)`, grouped under Pages / API / Resources. */
export function formatRoutes(routes: Partial<Routes>): string {
  const lines: string[] = []
  const section = (title: string, items: string[] | undefined): void => {
    if (!items) return
    if (lines.length) lines.push('')
    lines.push(`${title}:`, ...(items.length ? items.map(i => `  ${i}`) : ['  (none)']))
  }
  section('Pages', routes.pages?.map(p => `${p.path}  (${p.file})`))
  section('API', routes.api?.map(r => `${r.method.padEnd(6)} ${r.path}  (${r.file}${r.permission === undefined ? '' : `; endpoint: ${r.permission}`})`))
  section('Resources', routes.resources?.map((r) => {
    const note = r.permission === undefined ? r.action : `${r.action}: ${r.permission}`
    return `${r.method.padEnd(6)} ${r.path}  (${note})`
  }))
  return lines.join('\n')
}

export default defineCommand({
  meta: {
    name: 'routes',
    description: 'List pages, server API routes and resource endpoints.',
  },
  args: {
    json: { type: 'boolean', description: 'Print JSON: { pages, api, resources } (only the --kind key when given)', default: false },
    kind: { type: 'string', description: `Only one kind: ${ROUTE_KINDS.join(', ')}` },
  },
  async run({ args }) {
    const kind = args.kind
    if (kind !== undefined && !isRouteKind(kind)) {
      throw knitError('KNIT_E2001', `Unknown kind "${kind}". Kinds: ${ROUTE_KINDS.join(', ')}.`)
    }
    const description = await describeProject({ migrations: false })
    const routes = selectRoutes(description.routes, kind)
    console.log(args.json ? JSON.stringify(routes, null, 2) : formatRoutes(routes))
    if (!args.json) for (const warning of description.warnings) console.error(`Warning: ${warning}`)
  },
})
