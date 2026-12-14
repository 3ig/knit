/**
 * `manage describe`: everything a Knit project contains, as one JSON document (for agents, editors
 * and humans). Built from the same discovery as the server, without opening the database, so it
 * works while `pnpm dev` runs. Migration status is added through the dev bridge when available.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { createTableRelationsHelpers, extractTablesRelationalConfig, getTableColumns, getTableName, is, One } from 'drizzle-orm'
import { getTableConfig, PgTable } from 'drizzle-orm/pg-core'
import { getAdminModels, getAdminPages, getDashboardCards } from '@knit-framework/core/admin'
import { getModelMeta } from '@knit-framework/core/models'
import { enabledSignInMethods } from '@knit-framework/core/config'
import { modelIdentity } from '@knit-framework/core/auth/types'
import { configureLogger } from '@knit-framework/core/logger'
import { discoverLayerModules } from '@knit-framework/core/kernel/platform'
import { discoverLayerResources, normalizeResourcePrefix } from '@knit-framework/core/kernel/resources'
import { apiRoute, discoverLayerEndpoints, pageRoute, type DiscoveredEndpoint } from '@knit-framework/core/kernel/endpoints'
import { defineEndpoint, describeEndpointRule, getEndpoints, registerEndpointModules, type EndpointModule } from '@knit-framework/core/endpoints'
import { getChannels, registerChannelModules } from '@knit-framework/core/realtime'
import { buildOpenApiDocument, describeRule, getResources, registerResourceModules, resourceRateLimit, type OpenApiDocument } from '@knit-framework/core/resources'
import type { RateLimitOption } from '@knit-framework/core/rate-limit'
import { DEFAULT_RESOURCE_PREFIX, RESOURCE_ACTIONS, type ResourceAction } from '@knit-framework/core/resources/types'
import { listTasks, registerTaskModules } from '@knit-framework/core/tasks'
import type { ArgsDef, CommandDef } from 'citty'
import { join, relative, resolve } from 'pathe'
import { BUILTIN_COMMANDS } from './builtins'
import { discoverCommands } from './custom-commands'
import { loadMergedSchema } from './database'
import { readMigrationState } from './dev-bridge'
import { loadProjectConfig, type ProjectConfig } from './platform'

export const DESCRIBE_FORMAT = 1

export interface DescribedColumn {
  /** JS property name (what code and admin options use). */
  key: string
  /** SQL column name. */
  column: string
  type: string
  nullable: boolean
  primaryKey: boolean
  unique: boolean
  hasDefault: boolean
  /** `auth_user.id` for a foreign key. */
  references?: string
  enumValues?: string[]
}

export interface DescribedModel {
  /** SQL table name. */
  table: string
  /** Export name in the layer's schema.ts (`tables.<export>`, `useDB().query.<export>`). */
  export: string
  layer: string
  app: string
  model: string
  /** Default permission names. */
  permissions: string[]
  columns: DescribedColumn[]
  /** Relation names usable in `with: { … }`, with their target table and kind. */
  relations: { name: string, kind: 'one' | 'many', target: string }[]
  /** Admin slug, when registered. */
  admin?: string
  /**
   * What the model's `defineModelMeta` sets (absent without one): names, the default order, the
   * search fields, and which of soft delete, change history, full-text search and a row-level
   * policy are on. Raw `useDB()` queries on a model with `softDelete` need `notDeletedWhere(table)`.
   */
  options?: {
    verboseName?: string
    verboseNamePlural?: string
    ordering?: string[]
    searchFields?: string[]
    /** The field `delete()` stamps instead of removing the row. */
    softDelete?: string
    /** Every write through `useModel` is recorded in `knit_history`. */
    history?: true
    /** The search vector field behind `useModel(table).search()`. */
    search?: string
    /** The parts of the row-level policy that are set: `scope`, `view`, `change`, `delete`, `create`, `assignOwner`, `assignOrganization`. */
    policy?: string[]
  }
}

/** One endpoint the resources handler serves. */
export interface ResourceRoute {
  method: string
  /** Path with `:param` placeholders, under the configured prefix. */
  path: string
  /** Resource slug; absent on the endpoints shared by all resources (index, OpenAPI, docs). */
  resource?: string
  action: ResourceAction | 'schema' | 'choices' | 'index' | 'openapi' | 'docs'
  /** The permission rule of a CRUD action, as in `resources[].permissions`. */
  permission?: string
}

/** Parts of the description that `describe --section` and the MCP tool can return alone. */
export const DESCRIBE_SECTIONS = ['apps', 'models', 'admin', 'resources', 'tasks', 'channels', 'routes', 'commands', 'migrations', 'settings', 'warnings'] as const
export type DescribeSection = (typeof DESCRIBE_SECTIONS)[number]

export function isDescribeSection(value: string): value is DescribeSection {
  return (DESCRIBE_SECTIONS as readonly string[]).includes(value)
}

/** `{ <section>: … }`; `null` when the section is unavailable (migrations without a database). */
export function selectSection(description: ProjectDescription, section: DescribeSection): Record<string, unknown> {
  // The admin's pages and cards belong to its section.
  if (section === 'admin') return { admin: description.admin, adminPages: description.adminPages, dashboardCards: description.dashboardCards }
  return { [section]: description[section] ?? null }
}

export interface ProjectDescription {
  format: typeof DESCRIBE_FORMAT
  knit: { version: string }
  paths: { root: string, app: string, layers: string, migrations: string }
  database: { backend: 'pglite' | 'postgres', location: string }
  settings: Record<string, string>
  apps: {
    layer: string
    path: string
    labels: string[]
    spa: boolean
    files: { schema?: string, admin?: string, tasks: string[], resources: string[], channels: string[], sitemaps: string[], commands: string[] }
  }[]
  models: DescribedModel[]
  /** Registered admin models; `label`, `searchFields` and `ordering` as resolved (the model's meta fills what the registration leaves out). */
  admin: { slug: string, table: string, group: string, label: string, listDisplay: string[], searchFields: string[], listFilter: string[], ordering: string[] }[]
  /** Custom admin pages (`registerAdminPage`). */
  adminPages: { path: string, label: string, group: string, permission?: string }[]
  /** Dashboard cards (`registerDashboardCard`). */
  dashboardCards: { name: string, component: string, title?: string, permission?: string }[]
  /**
   * Resources, with `searchFields`, `ordering` and `perPage` as resolved (the model's meta fills what
   * the resource leaves out) and the limit on reads and writes per caller (`120/60s`, or `none`).
   */
  resources: {
    slug: string
    table: string
    url: string
    fields: string[]
    writable: string[]
    permissions: Record<string, string>
    filterFields: string[]
    searchFields: string[]
    ordering: string[]
    pagination: 'page' | 'cursor'
    perPage: number
    maxPerPage: number
    rateLimit: { read: string, write: string }
  }[]
  tasks: { name: string, schedule?: string, description?: string }[]
  channels: { name: string, description?: string }[]
  routes: {
    pages: { path: string, file: string, layer: string }[]
    /** Server routes; those declared with `defineEndpoint()` also carry their `permission` and `summary`. */
    api: { method: string, path: string, file: string, layer: string, permission?: string, summary?: string, rateLimit?: string }[]
    /** Endpoints generated from `defineResource()`, plus the shared index, OpenAPI document and docs page. */
    resources: ResourceRoute[]
  }
  commands: { name: string, description: string, layer?: string }[]
  migrations?: { name: string, applied: boolean }[]
  /** Problems met while describing (a module that failed to import, an unreachable database). */
  warnings: string[]
}

const POLICY_PARTS = ['scope', 'view', 'change', 'delete', 'create', 'assignOwner', 'assignOrganization'] as const

/** `{ options }` for a model with a `defineModelMeta`, else nothing. */
function modelOptions(table: PgTable): Pick<DescribedModel, 'options'> {
  const meta = getModelMeta(table)
  const policy = meta.policy ? POLICY_PARTS.filter(part => meta.policy![part] !== undefined) : []
  const options: NonNullable<DescribedModel['options']> = {
    ...(meta.ordering?.length ? { ordering: meta.ordering.map(String) } : {}),
    ...(meta.searchFields?.length ? { searchFields: meta.searchFields.map(String) } : {}),
    ...(meta.softDelete ? { softDelete: String(meta.softDelete) } : {}),
    ...(meta.history ? { history: true as const } : {}),
    ...(meta.search ? { search: String(meta.search) } : {}),
    ...(policy.length ? { policy } : {}),
  }
  if (!Object.keys(options).length) return {}
  return { options: { verboseName: meta.verboseName, verboseNamePlural: meta.verboseNamePlural, ...options } }
}

function listFiles(dir: string, pattern: RegExp, base = dir): string[] {
  if (!existsSync(dir)) return []
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) return listFiles(full, pattern, base)
    return pattern.test(entry.name) ? [relative(base, full)] : []
  }).sort()
}

export { apiRoute, pageRoute }

/**
 * The REST endpoints of one resource. `permissions` (action → rule) annotates the CRUD routes;
 * `choices` adds `_choices/:field` (served when a foreign key points at another resource's table).
 */
export function resourceEndpoints(
  prefix: string,
  slug: string,
  options: { permissions?: Partial<Record<ResourceAction, string>>, choices?: boolean } = {},
): ResourceRoute[] {
  const base = `${prefix}/${slug}`
  const crud = (method: string, path: string, action: ResourceAction): ResourceRoute => {
    const permission = options.permissions?.[action]
    return { method, path, resource: slug, action, ...(permission === undefined ? {} : { permission }) }
  }
  return [
    crud('GET', base, 'list'),
    crud('POST', base, 'create'),
    crud('GET', `${base}/:id`, 'retrieve'),
    crud('PATCH', `${base}/:id`, 'update'),
    crud('DELETE', `${base}/:id`, 'delete'),
    { method: 'GET', path: `${base}/_schema`, resource: slug, action: 'schema' },
    ...(options.choices ? [{ method: 'GET', path: `${base}/_choices/:field`, resource: slug, action: 'choices' as const }] : []),
  ]
}

/** The endpoints every project with resources has: the index, the OpenAPI document and (unless disabled) the docs page. */
export function sharedResourceEndpoints(prefix: string, docs = true): ResourceRoute[] {
  return [
    { method: 'GET', path: prefix, action: 'index' },
    { method: 'GET', path: `${prefix}/openapi.json`, action: 'openapi' },
    ...(docs ? [{ method: 'GET', path: `${prefix}/docs`, action: 'docs' as const }] : []),
  ]
}

export interface ResourceSettings {
  /** URL prefix of the resource endpoints. */
  prefix: string
  /** `info.title` of the OpenAPI document, when configured. */
  title?: string
  /** Whether `<prefix>/docs` is served. */
  docs: boolean
}

/**
 * `knitResources` as the app sees it: the first layer that sets a key wins (the app comes first),
 * then the defaults. The prefix is fixed at build time (routes are mounted then); no env override.
 */
export function resourceSettings(loaded: Pick<ProjectConfig, 'layers'>): ResourceSettings {
  const configured: { prefix?: string, title?: string, docs?: boolean } = {}
  for (const layer of loaded.layers) {
    const options = (layer.config as { knitResources?: { prefix?: unknown, title?: unknown, docs?: unknown } }).knitResources
    if (!options) continue
    if (configured.prefix === undefined && typeof options.prefix === 'string' && options.prefix) configured.prefix = options.prefix
    if (configured.title === undefined && typeof options.title === 'string' && options.title) configured.title = options.title
    if (configured.docs === undefined && typeof options.docs === 'boolean') configured.docs = options.docs
  }
  const prefix = configured.prefix || DEFAULT_RESOURCE_PREFIX
  return {
    prefix: normalizeResourcePrefix(prefix),
    ...(configured.title === undefined ? {} : { title: configured.title }),
    docs: configured.docs ?? true,
  }
}

function openApiFor(settings: ResourceSettings, config: ProjectConfig['config']): OpenApiDocument {
  return buildOpenApiDocument(getResources(), {
    prefix: settings.prefix,
    endpoints: getEndpoints(),
    apiTokens: config.knit.auth.apiTokens.enabled,
    rateLimit: config.knit.rateLimit.enabled,
    ...(settings.title === undefined ? {} : { title: settings.title }),
  })
}

/**
 * The OpenAPI 3.1 document of the project's resources, as the server builds it for
 * `<prefix>/openapi.json`, without a running server or a database.
 */
export async function projectOpenApi(): Promise<{ document: OpenApiDocument, warnings: string[] }> {
  configureLogger({ level: 'error', format: 'json' })
  const loaded = await loadProjectConfig()
  const warnings: string[] = []
  // Checks the merged schema like the server does, before resource modules import their tables.
  await loadMergedSchema(loaded.project)
  registerResourceModules(await importModules(discoverLayerResources(loaded.layers), warnings, loaded.project.root))
  registerEndpointModules(await importEndpointModules(discoverLayerEndpoints(loaded.layers), warnings, loaded.project.root))
  return { document: openApiFor(resourceSettings(loaded), loaded.config), warnings }
}

/**
 * Imports the route files that declare endpoints. They use the auto-imported `defineEndpoint`,
 * which outside the server is provided as a global while they load; their handlers never run here.
 */
/** Imports endpoint files with `defineEndpoint` available as a global (as Nitro auto-imports it). */
export async function importEndpointModules(found: readonly DiscoveredEndpoint[], warnings: string[], root: string): Promise<EndpointModule[]> {
  const scope = globalThis as { defineEndpoint?: unknown }
  const previous = scope.defineEndpoint
  scope.defineEndpoint = defineEndpoint
  try {
    const modules: EndpointModule[] = []
    for (const endpoint of found) {
      try {
        const module = await import(pathToFileURL(resolve(endpoint.path)).href) as Record<string, unknown>
        modules.push({ method: endpoint.method, path: endpoint.route, file: relative(root, endpoint.path), module })
      }
      catch (error) {
        warnings.push(`Could not import ${relative(root, endpoint.path)}: ${(error instanceof Error ? error.message : String(error)).split('\n')[0]}`)
      }
    }
    return modules
  }
  finally {
    if (previous === undefined) delete scope.defineEndpoint
    else scope.defineEndpoint = previous
  }
}

async function importModules(paths: { id: string, path: string }[], warnings: string[], root: string): Promise<Record<string, Record<string, unknown>>> {
  const modules: Record<string, Record<string, unknown>> = {}
  for (const m of paths) {
    try {
      modules[m.id] = await import(pathToFileURL(resolve(m.path)).href) as Record<string, unknown>
    }
    catch (error) {
      warnings.push(`Could not import ${relative(root, m.path)}: ${(error instanceof Error ? error.message : String(error)).split('\n')[0]}`)
    }
  }
  return modules
}

export interface DescribeOptions {
  /** Read migration status (direct, or through the running dev server). Default true. */
  migrations?: boolean
}

export async function describeProject(options: DescribeOptions = {}): Promise<ProjectDescription> {
  // Admin, task and resource modules log while registering; describe reports problems itself.
  configureLogger({ level: 'error', format: 'json' })
  const loaded: ProjectConfig = await loadProjectConfig()
  const { project, layers, config } = loaded
  const warnings: string[] = []
  const rel = (path: string): string => relative(project.root, path)

  // Models.
  const schema = await loadMergedSchema(project)
  const exportOf = new Map<PgTable, string>()
  const layerOf = new Map<PgTable, string>()
  for (const s of project.schemas) {
    const module = await import(pathToFileURL(s.schemaPath).href) as Record<string, unknown>
    for (const [name, value] of Object.entries(module)) {
      if (is(value, PgTable) && !layerOf.has(value)) {
        layerOf.set(value, s.layer)
        exportOf.set(value, name)
      }
    }
  }
  const relational = extractTablesRelationalConfig(schema, createTableRelationsHelpers)

  for (const admin of project.admins) await import(pathToFileURL(admin.adminPath).href)
  const adminModels = getAdminModels()
  const adminByTable = new Map(adminModels.map(m => [getTableName(m.table), m.slug]))

  const models: DescribedModel[] = [...layerOf.keys()].map((table) => {
    const config = getTableConfig(table)
    const keyOf = new Map(Object.entries(getTableColumns(table)).map(([key, c]) => [c.name, key]))
    const fks = new Map<string, string>()
    for (const fk of config.foreignKeys) {
      const ref = fk.reference()
      ref.columns.forEach((c, i) => fks.set(c.name, `${getTableName(ref.foreignTable)}.${ref.foreignColumns[i]!.name}`))
    }
    const { app, model } = modelIdentity(config.name)
    const exportName = exportOf.get(table)!
    const relConfig = relational.tables[exportName]
    return {
      table: config.name,
      export: exportName,
      layer: layerOf.get(table)!,
      app,
      model,
      permissions: ['view', 'add', 'change', 'delete'].map(a => `${app}.${a}_${model}`),
      columns: config.columns.map(c => ({
        key: keyOf.get(c.name) ?? c.name,
        column: c.name,
        type: c.getSQLType(),
        nullable: !c.notNull,
        primaryKey: c.primary,
        unique: c.isUnique,
        hasDefault: c.hasDefault,
        ...(fks.has(c.name) ? { references: fks.get(c.name) } : {}),
        ...(c.enumValues?.length ? { enumValues: [...c.enumValues] } : {}),
      })),
      relations: Object.entries(relConfig?.relations ?? {}).map(([name, r]) => ({
        name,
        kind: is(r, One) ? 'one' as const : 'many' as const,
        target: r.referencedTableName,
      })),
      ...(adminByTable.has(config.name) ? { admin: adminByTable.get(config.name) } : {}),
      ...modelOptions(table),
    }
  })

  // Platform modules (tasks, channels) and resources: imported like the server does.
  const taskFiles = discoverLayerModules(layers, 'tasks')
  const channelFiles = discoverLayerModules(layers, 'channels')
  const sitemapFiles = discoverLayerModules(layers, 'sitemaps')
  const resourceFiles = discoverLayerResources(layers)
  registerTaskModules(await importModules(taskFiles, warnings, project.root))
  registerChannelModules(await importModules(channelFiles, warnings, project.root))
  registerResourceModules(await importModules(resourceFiles, warnings, project.root))
  registerEndpointModules(await importEndpointModules(discoverLayerEndpoints(layers), warnings, project.root))
  const resourceConfig = resourceSettings(loaded)
  const prefix = resourceConfig.prefix
  // `_choices/:field` exists where the OpenAPI document has it (a foreign key to another resource).
  let openApiPaths: Record<string, unknown> = {}
  try {
    openApiPaths = getResources().length || getEndpoints().length ? openApiFor(resourceConfig, config).paths : {}
  }
  catch (error) {
    warnings.push(`Could not build the OpenAPI document: ${(error instanceof Error ? error.message : String(error)).split('\n')[0]}`)
  }

  // Routes: every layer's pages and server/api files.
  // The limit a route ends up with: its own rule, else the setting per minute; `none` when unlimited.
  const limits = config.knit.rateLimit
  const describeLimit = (option: RateLimitOption | undefined, kind: 'reads' | 'writes'): string => {
    if (!limits.enabled || option === false) return 'none'
    if (option) return option.max > 0 ? `${option.max}/${Math.max(1, option.window ?? 60)}s` : 'none'
    return limits[kind] > 0 ? `${limits[kind]}/60s` : 'none'
  }
  const pages: ProjectDescription['routes']['pages'] = []
  const api: ProjectDescription['routes']['api'] = []
  const endpointByRoute = new Map(getEndpoints().map(e => [`${e.method} ${e.path}`, e.definition]))
  for (const layer of project.layers) {
    const pagesDir = join(layer.rootDir, 'app', 'pages')
    for (const file of listFiles(pagesDir, /\.(vue|tsx|jsx)$/)) pages.push({ path: pageRoute(file), file: rel(join(pagesDir, file)), layer: layer.name })
    for (const [dir, routePrefix] of [['api', '/api'], ['routes', '']] as const) {
      const base = join(layer.rootDir, 'server', dir)
      for (const file of listFiles(base, /\.(ts|js|mjs)$/)) {
        const route = apiRoute(file, routePrefix)
        const endpoint = endpointByRoute.get(`${route.method} ${route.path}`)
        api.push({
          ...route,
          file: rel(join(base, file)),
          layer: layer.name,
          ...(endpoint ? { permission: describeEndpointRule(endpoint.options.permission) } : {}),
          ...(endpoint?.options.summary ? { summary: endpoint.options.summary } : {}),
          ...(endpoint ? { rateLimit: describeLimit(endpoint.options.rateLimit, route.method === 'GET' || route.method === 'HEAD' ? 'reads' : 'writes') } : {}),
        })
      }
    }
  }

  // Commands.
  const commands: ProjectDescription['commands'] = []
  for (const [name, load] of Object.entries(BUILTIN_COMMANDS)) {
    const cmd = (await load()).default as CommandDef<ArgsDef>
    const meta = typeof cmd.meta === 'function' ? await cmd.meta() : await cmd.meta
    commands.push({ name, description: meta?.description ?? '' })
  }
  for (const found of discoverCommands(project, new Set(Object.keys(BUILTIN_COMMANDS)))) {
    commands.push({ name: found.name, description: `custom command (${rel(found.path)})`, layer: found.layer })
  }

  // Migrations (optional: needs the database or the running dev server).
  let migrations: ProjectDescription['migrations']
  if (options.migrations !== false) {
    try {
      migrations = (await readMigrationState(project)).result.migrations.map(m => ({ name: m.name, applied: m.applied }))
    }
    catch (error) {
      warnings.push(`Migration status unavailable: ${(error instanceof Error ? error.message : String(error)).split('\n')[0]}`)
    }
  }

  const resources: ProjectDescription['resources'] = getResources().map((r) => {
    const all = Object.keys(getTableColumns(r.table))
    const excluded = new Set<string>(r.options.exclude ?? [])
    const fields = (r.options.fields ? [...r.options.fields] : all).filter(f => !excluded.has(f))
    const readonly = new Set<string>(r.options.readonlyFields ?? [])
    const meta = getModelMeta(r.table)
    const pk = Object.entries(getTableColumns(r.table)).find(([, c]) => c.primary)?.[0] ?? 'id'
    const ordering = ((r.options.ordering ?? meta.ordering ?? []) as readonly string[]).map(String)
    return {
      slug: r.slug,
      table: getTableName(r.table),
      url: `${prefix}/${r.slug}`,
      fields,
      writable: fields.filter(f => !readonly.has(f) && !getTableColumns(r.table)[f]?.primary),
      permissions: Object.fromEntries(RESOURCE_ACTIONS.map((action) => {
        const configured = r.options.permissions?.[action]
        return [action, configured === undefined ? (action === 'list' || action === 'retrieve' ? 'public' : 'denied') : describeRule(configured)]
      })),
      filterFields: (r.options.filterFields ?? []).map(String),
      searchFields: ((r.options.searchFields ?? meta.searchFields ?? []) as readonly string[]).map(String).filter(f => fields.includes(f)),
      ordering: ordering.length ? ordering : [`-${pk}`],
      pagination: r.options.pagination ?? 'page',
      perPage: r.options.perPage ?? meta.perPage ?? 20,
      maxPerPage: Math.max(1, r.options.maxPerPage ?? 100),
      rateLimit: {
        read: describeLimit(resourceRateLimit(r.options.rateLimit, 'read'), 'reads'),
        write: describeLimit(resourceRateLimit(r.options.rateLimit, 'write'), 'writes'),
      },
    }
  })
  const resourceRoutes: ResourceRoute[] = resources.length
    ? [
        ...sharedResourceEndpoints(prefix, resourceConfig.docs),
        ...resources.flatMap(r => resourceEndpoints(prefix, r.slug, {
          permissions: r.permissions,
          choices: `${prefix}/${r.slug}/_choices/{field}` in openApiPaths,
        })),
      ]
    : []

  const byLayer = <T extends { path: string }>(list: readonly (T & { layer?: string })[], rootDir: string): string[] =>
    list.filter(m => resolve(m.path).startsWith(`${resolve(rootDir)}/`)).map(m => rel(m.path))
  // Knit's version is @knit-framework/core's, as the app resolves it (workspace or npm).
  const corePkgPath = createRequire(join(project.appDir, 'package.json')).resolve('@knit-framework/core/package.json')
  const corePkg = JSON.parse(readFileSync(corePkgPath, 'utf8')) as { version?: string }
  // Installed packages are shown by name, not by their store path.
  const layerPath = (dir: string): string => {
    const r = rel(dir)
    if (!r.split('/').includes('node_modules')) return r || '.'
    const after = r.slice(r.lastIndexOf('node_modules/') + 'node_modules/'.length)
    return after.startsWith('@') ? after.split('/').slice(0, 2).join('/') : after.split('/')[0]!
  }

  return {
    format: DESCRIBE_FORMAT,
    knit: { version: corePkg.version ?? 'unknown' },
    paths: { root: project.root, app: rel(project.appDir), layers: rel(project.layersDir), migrations: rel(project.migrationsDir) },
    database: project.databaseUrl
      ? { backend: 'postgres', location: new URL(project.databaseUrl).host }
      : { backend: 'pglite', location: rel(project.dataDir) },
    settings: {
      'knit.tasks.backend': config.knit.tasks.backend,
      'knit.realtime.backend': config.knit.realtime.backend,
      'knit.cache.driver': config.knit.cache.driver,
      'knit.storage.driver': config.knit.storage.driver,
      'mail.mailer': config.mail.mailer || (config.mail.url ? 'smtp' : 'console'),
      'knitResources.prefix': prefix,
      'knit.auth.signInMethods': enabledSignInMethods(config).join(', '),
      'knit.auth.twoFactor': config.knit.auth.twoFactor,
      'knit.auth.organizations.enabled': String(config.knit.auth.organizations.enabled),
      'knit.auth.apiTokens.enabled': String(config.knit.auth.apiTokens.enabled),
      'knit.rateLimit': limits.enabled ? `${limits.store} store · ${(['writes', 'uploads', 'reads'] as const).map(k => `${k} ${limits[k] > 0 ? `${limits[k]}/min` : 'unlimited'}`).join(', ')}` : 'off',
      'knit.auth.sessionCache': `${config.knit.auth.sessionCache}s`,
    },
    apps: layers.length
      ? project.layers.map((layer) => {
          const schemaInfo = project.schemas.find(s => resolve(s.rootDir) === resolve(layer.rootDir))
          const nuxtLayer = layers.find(l => resolve(l.config.rootDir ?? l.cwd) === resolve(layer.rootDir))
          const knit = (nuxtLayer?.config as { knit?: { spa?: boolean } } | undefined)?.knit
          const admin = project.admins.find(a => resolve(a.rootDir) === resolve(layer.rootDir))
          return {
            layer: layer.name,
            path: layerPath(layer.rootDir),
            labels: schemaInfo?.apps ?? [],
            spa: Boolean(knit?.spa),
            files: {
              ...(schemaInfo ? { schema: rel(schemaInfo.schemaPath) } : {}),
              ...(admin ? { admin: rel(admin.adminPath) } : {}),
              tasks: byLayer(taskFiles, layer.rootDir),
              resources: byLayer(resourceFiles, layer.rootDir),
              channels: byLayer(channelFiles, layer.rootDir),
              sitemaps: byLayer(sitemapFiles, layer.rootDir),
              commands: listFiles(join(layer.rootDir, 'commands'), /^[^_].*\.ts$/).map(f => rel(join(layer.rootDir, 'commands', f))),
            },
          }
        })
      : [],
    models,
    admin: adminModels.map(m => ({
      slug: m.slug,
      table: m.tableName,
      group: m.config.group,
      label: m.config.label,
      // Columns only: a computed column (`{ name, value }`) is listed by its name.
      listDisplay: (m.config.listDisplay ?? []).map(c => (typeof c === 'string' ? c : c.name)),
      searchFields: ((m.config.searchFields ?? getModelMeta(m.table).searchFields ?? []) as readonly string[]).map(String),
      listFilter: (m.config.listFilter ?? []).map(String),
      ordering: ((m.config.ordering ?? getModelMeta(m.table).ordering ?? []) as readonly string[]).map(String),
    })),
    adminPages: getAdminPages().map(p => ({ path: `/admin/${p.path}`, label: p.label, group: p.group, ...(p.permission ? { permission: String(p.permission) } : {}) })),
    dashboardCards: getDashboardCards().map(c => ({ name: c.name, component: c.component, ...(c.title ? { title: c.title } : {}), ...(c.permission ? { permission: String(c.permission) } : {}) })),
    resources,
    tasks: listTasks().map(t => ({
      name: t.definition.name,
      ...(t.definition.schedule ? { schedule: t.definition.schedule } : {}),
      ...(t.definition.description ? { description: t.definition.description } : {}),
    })),
    channels: getChannels().map(c => ({ name: c.name, ...(c.options.description ? { description: c.options.description } : {}) })),
    routes: { pages, api, resources: resourceRoutes },
    commands,
    ...(migrations ? { migrations } : {}),
    warnings,
  }
}
