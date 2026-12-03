import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { toAppLabel } from '@knit-framework/core/kernel'
import { tablesOf } from '@knit-framework/core/models'
import { getTableColumns, getTableName } from 'drizzle-orm'
import { getTableConfig, type PgTable } from 'drizzle-orm/pg-core'
import { defineCommand } from 'citty'
import { consola } from 'consola'
import { join, relative, resolve } from 'pathe'
import { BUILTIN_COMMANDS } from '../builtins'
import { loadProject, resolveProject, type Project } from '../project'
import {
  addPolicyToSchema,
  channelFile,
  commandFile,
  GENERATE_KINDS,
  GENERATED_PATHS,
  namesOf,
  pageFile,
  resourceFile,
  taskFile,
  testFile,
  type AppNames,
  type GenerateKind,
} from '../templates/files'
import { assertName, assertNewFiles, NAME_RULE, parseKind, resourceInSource, TABLE_KINDS, writeNewFiles } from '../templates/generate'
import { modelFromTable, type ModelInfo } from '../templates/model'
import { knitError } from '@knit-framework/core/errors'

/** What to do after each kind of file appears. */
const NEXT: Record<GenerateKind, (app: AppNames, name: string, label: string) => string> = {
  resource: (_app, name) => `A running \`pnpm dev\` picks it up: open /api/r/${name} (docs at /api/r/docs; the prefix is /api/r unless you changed knitResources.prefix).`,
  task: (_app, name, label) => `Run it now: pnpm manage runtask ${label}.${name} (a running \`pnpm dev\` picks it up by itself).`,
  channel: (_app, name, label) => `Subscribe with useRealtime('${label}:${name}'); a running \`pnpm dev\` picks it up by itself.`,
  command: (_app, name) => `Run it: pnpm manage ${name}`,
  test: () => 'Run it: pnpm manage test --unit',
  page: (app, name) => `Open /${app.kebab}${name === 'index' ? '' : `/${name}`} (a running \`pnpm dev\` picks new pages up by itself).`,
  policy: () => 'Edit the rules at the bottom of the schema; the admin, resources and broadcasts apply them at once. Then test it: sign in as two users and check that one cannot change the other\'s row (docs/permissions.md, "Testing").',
}

/** The column whose foreign key points at the users table (`auth_user`), as the table's property name. */
function ownerFieldOf(table: PgTable): string | undefined {
  const columns = Object.entries(getTableColumns(table))
  for (const fk of getTableConfig(table).foreignKeys) {
    const reference = fk.reference()
    if (getTableName(reference.foreignTable) !== 'auth_user' || reference.columns.length !== 1) continue
    const found = columns.find(([, column]) => column === reference.columns[0])
    if (found) return found[0]
  }
  return undefined
}

/**
 * The column that ties a row to an organization: the one whose foreign key points at
 * `auth_organization`, else a column named `organizationId`.
 */
function organizationFieldOf(table: PgTable): string | undefined {
  const columns = Object.entries(getTableColumns(table))
  for (const fk of getTableConfig(table).foreignKeys) {
    const reference = fk.reference()
    if (getTableName(reference.foreignTable) !== 'auth_organization' || reference.columns.length !== 1) continue
    const found = columns.find(([, column]) => column === reference.columns[0])
    if (found) return found[0]
  }
  return columns.some(([key]) => key === 'organizationId') ? 'organizationId' : undefined
}

/** `generate policy <app> <model>`: appends a commented policy to the app's schema.ts. */
async function generatePolicy(project: Project, layerDir: string, app: string, model: string, args: { 'dry-run': boolean, 'json': boolean, 'organization': boolean }): Promise<void> {
  const loaded = await loadSchemaTable(layerDir, app, model)
  const source = readFileSync(loaded.schemaPath, 'utf8')
  const ownerField = ownerFieldOf(loaded.table)
  const organizationField = args.organization ? organizationFieldOf(loaded.table) : undefined
  if (args.organization && !organizationField) {
    throw knitError('KNIT_E2001', `\`${loaded.model.exportName}\` has no column for its organization. Add one to the table first, e.g. \`organizationId: text('organization_id').notNull().references(() => organization.id, { onDelete: 'cascade' })\` (with \`organization\` from '@knit-framework/core/schema'), then run this again (docs/organizations.md).`)
  }
  const contents = addPolicyToSchema(source, { exportName: loaded.model.exportName, label: loaded.model.label, model: loaded.model.model, ...(ownerField ? { ownerField } : {}), ...(organizationField ? { organizationField } : {}) })
  const file = relative(project.root, loaded.schemaPath)
  if (args['dry-run']) {
    if (args.json) console.log(JSON.stringify({ kind: 'policy', app, files: [file], contents: { [file]: contents }, dryRun: true }, null, 2))
    else consola.log(`Would add a policy for ${loaded.model.exportName} to ${file} (and its imports):\n${contents.slice(contents.lastIndexOf('\n// Row-level policy'))}`)
    return
  }
  writeFileSync(loaded.schemaPath, contents)
  if (args.json) {
    console.log(JSON.stringify({ kind: 'policy', app, files: [file], ownerField: ownerField ?? null, organizationField: organizationField ?? null }, null, 2))
    return
  }
  consola.log(`  updated ${file}`)
  if (organizationField) consola.info('Organizations must be on for the scope to match rows: NUXT_KNIT_AUTH_ORGANIZATIONS_ENABLED=true.')
  else if (!ownerField) consola.warn(`\`${loaded.model.exportName}\` has no column pointing at the users table, so every rule starts commented out.`)
  consola.info(NEXT.policy({} as AppNames, '', ''))
}

function appDirs(project: Project): string[] {
  if (!existsSync(project.layersDir)) return []
  return readdirSync(project.layersDir).filter(entry => statSync(join(project.layersDir, entry)).isDirectory()).sort()
}

/** The app label from the layer's nuxt.config (`knit: { app: '…' }`), else its name in snake_case. */
function readAppLabel(layerDir: string, app: string): string {
  const config = join(layerDir, 'nuxt.config.ts')
  const configured = existsSync(config) ? /\bknit:\s*\{[^}]*?\bapp:\s*['"]([a-z][a-z0-9_]*)['"]/.exec(readFileSync(config, 'utf8'))?.[1] : undefined
  return configured ?? toAppLabel(app)
}

/** Imports the app's schema and returns the model `--table` names (or the app's only model). */
async function loadModel(layerDir: string, app: string, table: string | undefined): Promise<ModelInfo> {
  return (await loadSchemaTable(layerDir, app, table)).model
}

/** The model's table, its `ModelInfo` and the schema file; `table` is the export name or the model name (`post`). */
async function loadSchemaTable(layerDir: string, app: string, table: string | undefined): Promise<{ model: ModelInfo, table: PgTable, schemaPath: string }> {
  const project = await loadProject()
  const schema = project.schemas.find(s => resolve(s.rootDir) === layerDir)
  const where = relative(project.root, join(layerDir, 'server/database/schema.ts'))
  if (!schema) throw knitError('KNIT_E2006', `App "${app}" has no models: ${where} was not found, or the app is missing from \`extends\` in the app's nuxt.config.ts.`)
  const tables = tablesOf(await import(pathToFileURL(schema.schemaPath).href) as Record<string, unknown>)
  const exports = Object.keys(tables).sort()
  if (!exports.length) throw knitError('KNIT_E2006', `${where} exports no tables yet. Add a \`pgTable(...)\` first.`)
  const label = schema.apps[0] ?? readAppLabel(layerDir, app)
  const byModel = table === undefined ? undefined : exports.find(e => modelFromTable(e, tables[e]!, label).model === table.replace(/-/g, '_'))
  const exportName = table === undefined ? (exports.length === 1 ? exports[0] : undefined) : (tables[table] ? table : byModel ?? table)
  if (exportName === undefined) throw knitError('KNIT_E2006', `App "${app}" has several models. Pass --table with one of: ${exports.join(', ')}.`)
  const found = tables[exportName]
  if (!found) throw knitError('KNIT_E2006', `${where} has no table exported as "${exportName}". Tables: ${exports.join(', ')}.`)
  return { model: modelFromTable(exportName, found, label), table: found as PgTable, schemaPath: schema.schemaPath }
}

/** Finds the resource that serves the model, so a page can list it through `useResource`. */
function findResource(layerDir: string, app: string, model: ModelInfo): { slug: string, search: boolean } {
  const dir = join(layerDir, 'server/resources')
  const files = existsSync(dir) ? readdirSync(dir).filter(file => file.endsWith('.ts')).sort() : []
  for (const file of files) {
    const found = resourceInSource(readFileSync(join(dir, file), 'utf8'), model.exportName, model.tableName)
    if (found) return found
  }
  throw knitError('KNIT_E2012',
    `No resource for \`${model.exportName}\` in layers/${app}/server/resources, and a page reads its rows through one. `
    + `Create it first: pnpm manage generate resource ${app} ${model.model.replace(/_/g, '-')}s --table ${model.exportName} (or pass --resource <slug>).`,
  )
}

export default defineCommand({
  meta: {
    name: 'generate',
    alias: 'g',
    description: `Add one file to an existing app: ${GENERATE_KINDS.join(', ')}.`,
  },
  args: {
    'kind': { type: 'positional', description: `What to create: ${GENERATE_KINDS.join(' | ')}`, required: true },
    'app': { type: 'positional', description: 'The app (a folder in the layers directory), e.g. `shop`', required: true },
    'name': { type: 'positional', description: 'File name without extension, e.g. `order-items` (for policy: the model, e.g. `shopItem`)', required: true },
    'table': { type: 'string', description: `For ${TABLE_KINDS.join(', ')}: the model's export name in the app's schema, e.g. \`shopItem\` (default: the app's only model)` },
    'resource': { type: 'string', description: 'For page with --table: slug of the resource to read (default: the app\'s resource for that table)' },
    'organization': { type: 'boolean', description: 'For policy: scope the rows to the active organization (inActiveOrganization + assignOrganization on the model\'s organizationId column)', default: false },
    'dry-run': { type: 'boolean', description: 'Write nothing; print the file and its contents', default: false },
    'json': { type: 'boolean', description: 'Print `{ kind, app, files }` as JSON (with --dry-run: `{ kind, app, files, contents }`)', default: false },
  },
  async run({ args }) {
    const kind = parseKind(args.kind)
    const project = resolveProject()
    const apps = appDirs(project)
    const layersDir = relative(project.root, project.layersDir)
    if (!apps.includes(args.app)) {
      throw knitError('KNIT_E2005', `No app "${args.app}" in ${layersDir}/. ${apps.length ? `Apps: ${apps.join(', ')}.` : 'Create one with `pnpm manage startapp <name>`.'}`)
    }
    const app = namesOf(args.app)
    if (!app) throw knitError('KNIT_E2001', `Invalid app name "${args.app}".`)
    if (kind === 'policy') {
      if (args.table !== undefined || args.resource !== undefined) throw knitError('KNIT_E2001', '`generate policy <app> <model>` takes the model as its name (its export, e.g. `shopItem`, or `item`), not --table or --resource.')
      await generatePolicy(project, join(project.layersDir, args.app), args.app, args.name, { 'dry-run': args['dry-run'], 'json': args.json, 'organization': args.organization })
      return
    }
    if (args.organization) throw knitError('KNIT_E2001', '--organization goes with `generate policy <app> <model>`.')
    const name = assertName(`${kind} name`, args.name)
    const layerDir = join(project.layersDir, args.app)
    const path = GENERATED_PATHS[kind](app, name)
    // Before loading the project: an existing file is the most common mistake.
    assertNewFiles(layerDir, [path])

    if (args.table !== undefined && !TABLE_KINDS.includes(kind)) throw knitError('KNIT_E2001', `--table is for ${TABLE_KINDS.join(', ')}; a ${kind} is not about one model.`)
    if (args.resource !== undefined && (kind !== 'page' || args.table === undefined)) throw knitError('KNIT_E2001', '--resource goes with `generate page … --table <export>`.')
    if (args.resource !== undefined) assertResourceSlug(args.resource)
    if (kind === 'command' && name in BUILTIN_COMMANDS) throw knitError('KNIT_E2001', `"${name}" is a built-in command; pick another name.`)

    let label = readAppLabel(layerDir, args.app)
    let contents: string
    switch (kind) {
      case 'task':
        contents = taskFile(label, name)
        break
      case 'channel':
        contents = channelFile(label, name)
        break
      case 'command':
        contents = commandFile(name)
        break
      case 'resource': {
        const model = await loadModel(layerDir, args.app, args.table)
        contents = resourceFile({ slug: name, model })
        break
      }
      case 'test': {
        const model = await loadModel(layerDir, args.app, args.table)
        contents = testFile(app, model)
        break
      }
      case 'page': {
        const title = namesOf(name === 'index' ? args.app : name)?.title ?? name
        if (args.table === undefined) {
          contents = pageFile({ title })
          break
        }
        const model = await loadModel(layerDir, args.app, args.table)
        label = model.label
        const source = args.resource !== undefined ? { slug: args.resource, search: false } : findResource(layerDir, args.app, model)
        contents = pageFile({ title, key: `${app.kebab}-${name}`, list: { model, resource: source.slug, search: source.search } })
        break
      }
    }

    if (args['dry-run']) {
      assertNewFiles(layerDir, [path])
      const file = relative(project.root, join(layerDir, path))
      if (args.json) console.log(JSON.stringify({ kind, app: args.app, files: [file], contents: { [file]: contents }, dryRun: true }, null, 2))
      else consola.log(`Would create ${file}:\n\n${contents}`)
      return
    }
    const files = writeNewFiles(layerDir, { [path]: contents }).map(file => relative(project.root, join(layerDir, file)))
    if (args.json) {
      console.log(JSON.stringify({ kind, app: args.app, files }, null, 2))
      return
    }
    for (const file of files) consola.log(`  created ${file}`)
    consola.info(NEXT[kind](app, name, label))
  },
})

function assertResourceSlug(slug: string): void {
  if (!/^[\w-]+$/.test(slug)) throw knitError('KNIT_E2001', `Invalid --resource "${slug}": a resource slug has letters, digits, "-" and "_" (the name rule for new files is ${NAME_RULE}).`)
}
