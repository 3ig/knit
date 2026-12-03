/**
 * `manage mcp`: a Model Context Protocol server (stdio) that lets coding agents ask the project
 * about itself: models, resources, routes, the OpenAPI document, checks, migrations and Knit's
 * own guides.
 *
 * - Tools run the matching `manage … --json` command in a child process, so they never share
 *   module state and nothing but JSON-RPC reaches stdout. Each declares an `outputSchema` and
 *   returns `structuredContent` next to the same JSON as text.
 * - The describe document is kept in memory and rebuilt when a file it is made from changes
 *   (see `describeCacheKey`). Migration status is read fresh every time.
 * - Resources: `knit://describe`, `knit://docs/{topic}` (every guide, `errors/KNIT_E1203` for a page
 *   in a section) and `knit://agents`
 *   (the project's AGENTS.md).
 * - Tools are read-only by default. `manage mcp --allow-writes` adds `knit_makemigrations`,
 *   `knit_migrate`, `knit_generate` and `knit_startapp`.
 *
 * Register it with `{ "command": "pnpm", "args": ["-s", "manage", "mcp"] }` (`-s` keeps pnpm's
 * banner off stdout).
 */
import { spawn } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { McpServer, ResourceTemplate } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { appPaths, resolveSettings } from '@knit-framework/core/kernel/settings'
import { defineCommand } from 'citty'
import { basename, dirname, join, resolve } from 'pathe'
import { z } from 'zod'
import { knitError } from '@knit-framework/core/errors'

/** The `knit` bin: it registers tsx itself, so children need no loader flags. */
const CLI_BIN = fileURLToPath(new URL('../../bin/knit.mjs', import.meta.url))
// Kept in step with DESCRIBE_SECTIONS and ROUTE_KINDS; importing those modules would load the
// whole describe machinery into the server process, which only ever runs it in children.
const SECTIONS = ['apps', 'models', 'admin', 'resources', 'tasks', 'channels', 'routes', 'commands', 'migrations', 'settings', 'warnings'] as const
const ROUTE_KINDS = ['pages', 'api', 'resources'] as const
const GENERATE_KINDS = ['resource', 'task', 'channel', 'command', 'test', 'page', 'policy'] as const

export const READ_TOOLS = [
  'knit_describe',
  'knit_model',
  'knit_resource',
  'knit_routes',
  'knit_openapi',
  'knit_check',
  'knit_doctor',
  'knit_migrations',
  'knit_migration_plan',
  'knit_pending_migration_sql',
  'knit_sqlmigrate',
  'knit_docs',
  'knit_reference',
  'knit_errors',
  'knit_outbox',
  'knit_tasks',
] as const
export const WRITE_TOOLS = ['knit_makemigrations', 'knit_migrate', 'knit_generate', 'knit_startapp'] as const

type Json = Record<string, unknown>

function isRecord(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** The CLI's own version (the MCP server's version). */
export function cliVersion(): string {
  const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as { version?: string }
  return pkg.version ?? '0.0.0'
}

// --- Guides ---------------------------------------------------------------------------------

function coreDocsDir(root: string): string | undefined {
  try {
    return join(dirname(createRequire(join(root, 'package.json')).resolve('@knit-framework/core/package.json')), 'docs')
  }
  catch {
    return undefined
  }
}

/**
 * Where Knit's guides are. In the Knit repository they are the sources in `<root>/docs`
 * (`packages/core/docs` is a copy made when packing). In a project they ship inside
 * `@knit-framework/core`; the project's own `docs/` folder is never used.
 */
export function guidesDir(root: string): string | undefined {
  const repoDocs = join(root, 'docs')
  if (existsSync(join(root, 'packages', 'core', 'package.json')) && existsSync(repoDocs)) return repoDocs
  const core = coreDocsDir(root)
  return core && existsSync(core) ? core : undefined
}

/** Folders that hold files, not guides. */
const NOT_GUIDE_DIRS = new Set(['screenshots', 'assets', 'files'])

/**
 * Guide names, sorted: `models` for `models.md`, `reference/models` for a page in a section, and
 * `reference` for the section's overview (`reference/index.md`). `README.md` files are skipped.
 */
export function listGuides(dir: string | undefined, prefix = ''): string[] {
  if (!dir || !existsSync(dir)) return []
  const names: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!NOT_GUIDE_DIRS.has(entry.name) && !entry.name.startsWith('.')) names.push(...listGuides(join(dir, entry.name), `${prefix}${entry.name}/`))
      continue
    }
    if (!entry.name.endsWith('.md') || entry.name === 'README.md') continue
    const name = basename(entry.name, '.md')
    if (name === 'index') {
      if (prefix) names.push(prefix.slice(0, -1))
    }
    else {
      names.push(`${prefix}${name}`)
    }
  }
  return names.sort()
}

/** The file a guide name lives in: `<name>.md`, or `<name>/index.md` for a section's overview. */
export function guideFile(dir: string, name: string): string {
  const file = join(dir, `${name}.md`)
  return existsSync(file) ? file : join(dir, name, 'index.md')
}

/** Top-level guides and section overviews, plus each section's pages. */
export function groupGuideNames(guides: readonly string[]): { guides: string[], sections: Record<string, string[]> } {
  const sections: Record<string, string[]> = {}
  for (const name of guides) {
    const cut = name.lastIndexOf('/')
    if (cut !== -1) (sections[name.slice(0, cut)] ??= []).push(name)
  }
  return { guides: guides.filter(name => !name.includes('/')), sections }
}

/** One entry of docs/reference/reference.json, flattened for searching. */
export interface ReferenceEntry {
  name: string
  kind: string
  importFrom: string
  signature: string
  summary: string
  [key: string]: unknown
}

/** Every symbol, component, setting and command in the generated reference, or undefined. */
export function readReference(dir: string | undefined): ReferenceEntry[] | undefined {
  const file = dir && join(dir, 'reference', 'reference.json')
  if (!file || !existsSync(file)) return undefined
  const data = JSON.parse(readFileSync(file, 'utf8')) as {
    symbols: ReferenceEntry[]
    components: { name: string, summary: string, props: unknown[], emits: unknown[] }[]
    commands: { name: string, description: string, args: unknown[] }[]
    settings: { env: string, path: string, description: string, default: unknown, example?: string }[]
  }
  return [
    ...data.symbols,
    ...data.components.map(c => ({ ...c, name: c.name, kind: 'component', importFrom: 'Auto-imported component', signature: `<${c.name}>`, summary: c.summary })),
    ...data.commands.map(c => ({ ...c, name: c.name, kind: 'command', importFrom: `pnpm manage ${c.name}`, signature: `pnpm manage ${c.name}`, summary: c.description })),
    ...data.settings.map(s => ({ ...s, name: s.env, kind: 'setting', importFrom: s.path.startsWith('env:') ? 'Environment variable' : `runtimeConfig.${s.path}`, signature: `${s.env}=${s.example ?? ''}`, summary: s.description })),
  ]
}

/** Exact name matches first (case-insensitive), else entries whose name or summary contain every query word. */
export function searchReference(entries: readonly ReferenceEntry[], options: { symbol?: string | undefined, query?: string | undefined }): ReferenceEntry[] {
  if (options.symbol) {
    const wanted = options.symbol.replace(/^Knit\./, '').toLowerCase()
    const exact = entries.filter(e => e.name.toLowerCase() === wanted || e.name.toLowerCase() === `<${wanted}>`)
    if (exact.length) return exact
  }
  const words = (options.query ?? options.symbol ?? '').toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return []
  return entries
    .map(e => ({ e, text: `${e.name} ${e.summary}`.toLowerCase() }))
    .filter(({ text }) => words.every(w => text.includes(w)))
    .sort((a, b) => Number(b.e.name.toLowerCase().includes(words[0]!)) - Number(a.e.name.toLowerCase().includes(words[0]!)))
    .map(({ e }) => e)
}

/** The guide's first heading, or its name. */
function guideTitle(dir: string, name: string): string {
  const heading = readFileSync(guideFile(dir, name), 'utf8').split('\n').find(line => line.startsWith('# '))
  return heading ? heading.slice(2).trim() : name
}

// --- Describe cache -------------------------------------------------------------------------

const SKIPPED_DIRS = new Set(['node_modules', '.nuxt', '.output', '.data', '.knit', '.git', 'dist'])

export interface DescribeCachePaths {
  appDir: string
  layersDir: string
  migrationsDir: string
  /** More layer folders (e.g. local layers outside `layersDir`, known from a previous describe). */
  layerDirs?: readonly string[]
}

/**
 * A fingerprint of the files `describe` is built from: the newest modification time and the
 * number of entries among each layer's `server/**`, `admin.ts`, `nuxt.config.ts`, `commands/**`
 * and `app/pages/**`, the sibling apps' `nuxt.config.ts`, the app's `.env`, the root
 * `package.json` and the migrations folder. Folders are counted too, so removing or adding a
 * file changes it. `node_modules` and build output are skipped.
 */
export function describeCacheKey(root: string, paths: DescribeCachePaths): string {
  let newest = 0
  let count = 0
  const seen = new Set<string>()
  const visit = (path: string, recursive: boolean): void => {
    if (seen.has(path)) return
    seen.add(path)
    const stat = statSync(path, { throwIfNoEntry: false })
    if (!stat) return
    count++
    if (stat.mtimeMs > newest) newest = stat.mtimeMs
    if (!recursive || !stat.isDirectory()) return
    for (const entry of readdirSync(path)) {
      if (!SKIPPED_DIRS.has(entry)) visit(join(path, entry), true)
    }
  }
  const subdirs = (dir: string): string[] => existsSync(dir)
    ? readdirSync(dir, { withFileTypes: true }).filter(e => e.isDirectory() && !SKIPPED_DIRS.has(e.name)).map(e => join(dir, e.name))
    : []

  const layerDirs = new Set([paths.appDir, ...subdirs(paths.layersDir), ...(paths.layerDirs ?? [])].map(d => resolve(d)))
  visit(paths.layersDir, false)
  for (const dir of layerDirs) {
    visit(dir, false)
    visit(join(dir, 'app'), false)
    visit(join(dir, 'nuxt.config.ts'), false)
    visit(join(dir, 'admin.ts'), false)
    visit(join(dir, 'server'), true)
    visit(join(dir, 'commands'), true)
    visit(join(dir, 'app', 'pages'), true)
  }
  for (const sibling of subdirs(dirname(paths.appDir))) visit(join(sibling, 'nuxt.config.ts'), false)
  visit(join(paths.appDir, '.env'), false)
  visit(join(root, 'package.json'), false)
  visit(paths.migrationsDir, true)
  return `${newest}:${count}`
}

/**
 * Keeps the last loaded value while `key` stays the same. `key` receives the cached value (it
 * may know more places to look than the first, blind key did).
 */
export class KeyedCache<T> {
  private hit: { key: string, value: T } | undefined
  private pending: Promise<T> | undefined

  constructor(private readonly key: (value: T | undefined) => string, private readonly load: () => Promise<T>) {}

  get(): Promise<T> {
    const previous = this.hit
    const before = this.key(previous?.value)
    if (previous && previous.key === before) return Promise.resolve(previous.value)
    this.pending ??= this.load()
      .then((value) => {
        // A change while loading may or may not be in `value`: don't keep it past this call.
        const changedMeanwhile = this.key(previous?.value) !== before
        this.hit = { key: changedMeanwhile ? '' : this.key(value), value }
        return value
      })
      .finally(() => {
        this.pending = undefined
      })
    return this.pending
  }

  invalidate(): void {
    this.hit = undefined
  }
}

// --- Running the CLI ------------------------------------------------------------------------

/** Runs `knit <args>` in a child process. */
function runManage(args: string[], cwd: string): Promise<{ code: number, stdout: string, stderr: string }> {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(process.execPath, [CLI_BIN, ...args], {
      cwd,
      env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let stdout = ''
    let stderr = ''
    child.stdout.on('data', (c: Buffer) => { stdout += c.toString() })
    child.stderr.on('data', (c: Buffer) => { stderr += c.toString() })
    child.once('error', reject)
    child.once('exit', code => resolvePromise({ code: code ?? 1, stdout, stderr }))
  })
}

/** The JSON document a `--json` command printed (ignoring any line before it). */
function parseJson(stdout: string): unknown {
  const start = stdout.search(/^[[{]/m)
  return JSON.parse(start >= 0 ? stdout.slice(start) : stdout)
}

/** A command that did not produce its JSON document. */
class ManageError extends Error {}

/**
 * Runs a `--json` command and returns its document. A non-zero exit is an error unless
 * `allowFailure` (for `check`, whose exit code reports the project's problems, not its own).
 */
async function manageJson(args: string[], cwd: string, allowFailure = false): Promise<Json> {
  const { code, stdout, stderr } = await runManage(args, cwd)
  const failed = (): ManageError => new ManageError(`pnpm manage ${args.join(' ')} failed (exit ${code}):\n${(stderr || stdout).trim()}`)
  if (code !== 0 && !allowFailure) throw failed()
  let value: unknown
  try {
    value = parseJson(stdout)
  }
  catch {
    throw failed()
  }
  if (!isRecord(value)) throw failed()
  return value
}

type ToolResult = { content: { type: 'text', text: string }[], structuredContent?: Json, isError?: boolean }

/** Structured content plus the same document as text (for clients that ignore structured output). */
const ok = (value: Json, text: string = JSON.stringify(value, null, 2)): ToolResult => ({
  content: [{ type: 'text', text }],
  structuredContent: value,
})

const fail = (message: string): ToolResult => ({ content: [{ type: 'text', text: message }], isError: true })

/** Turns a thrown error into an `isError` result, so the agent can read what went wrong. */
async function attempt(run: () => Promise<ToolResult>): Promise<ToolResult> {
  try {
    return await run()
  }
  catch (error) {
    return fail(error instanceof Error ? error.message : String(error))
  }
}

// --- Output schemas (honest about the top level, open below it) -------------------------------

const open = z.looseObject({})
const openList = z.array(open)
const names = z.array(z.string())

const modelOutput = z.looseObject({
  table: z.string(),
  export: z.string(),
  layer: z.string(),
  app: z.string(),
  model: z.string(),
  permissions: names,
  columns: openList,
  relations: openList,
  admin: z.string().optional(),
})
const routesOutput = z.looseObject({ pages: openList.optional(), api: openList.optional(), resources: openList.optional() })
const describeOutput = z.looseObject({
  format: z.number().optional(),
  knit: open.optional(),
  paths: open.optional(),
  database: open.optional(),
  settings: z.record(z.string(), z.string()).optional(),
  apps: openList.optional(),
  models: z.array(modelOutput).optional(),
  admin: openList.optional(),
  resources: openList.optional(),
  tasks: openList.optional(),
  channels: openList.optional(),
  routes: routesOutput.optional(),
  commands: openList.optional(),
  migrations: openList.nullable().optional().describe('null when the database (or the dev server) cannot be reached'),
  warnings: names.optional(),
})
const resourceOutput = z.looseObject({
  slug: z.string(),
  table: z.string(),
  url: z.string(),
  fields: names,
  writable: names,
  permissions: z.record(z.string(), z.string()),
  filterFields: names,
  searchFields: names,
  ordering: names,
  pagination: z.enum(['page', 'cursor']),
  perPage: z.number(),
  maxPerPage: z.number(),
  rateLimit: z.object({ read: z.string(), write: z.string() }),
  endpoints: z.array(z.looseObject({ method: z.string(), path: z.string(), action: z.string(), permission: z.string().optional() })),
})
const openApiOutput = z.looseObject({ openapi: z.string(), info: open, paths: z.record(z.string(), z.unknown()) })
const checkOutput = z.looseObject({
  results: z.array(z.looseObject({
    level: z.enum(['ok', 'warn', 'error']),
    message: z.string(),
    hint: z.string().optional(),
    code: z.string().optional().describe('Error code; read its page with knit_docs { topic: "errors/<code>" }'),
    docs: z.string().optional(),
  })),
  errors: z.number(),
  warnings: z.number(),
})
const migrationsOutput = z.looseObject({ migrations: z.array(z.looseObject({ name: z.string(), applied: z.boolean() })), via: z.string() })
const migrationSqlOutput = z.looseObject({ name: z.string(), statements: names })
const migrationPlanOutput = z.looseObject({ pending: z.array(migrationSqlOutput), via: z.string() })
const pendingSqlOutput = z.looseObject({ changes: z.boolean(), files: z.array(z.looseObject({ file: z.string(), sql: z.string() })) })
const referenceOutput = z.looseObject({
  matches: z.array(z.looseObject({ name: z.string(), kind: z.string(), importFrom: z.string(), signature: z.string(), summary: z.string() })),
  hint: z.string().optional(),
})
const docsOutput = z.looseObject({
  guides: names.optional(),
  sections: z.record(z.string(), names).optional(),
  hint: z.string().optional(),
  topic: z.string().optional(),
  markdown: z.string().optional(),
})
const makemigrationsOutput = z.looseObject({
  created: z.string().nullable().optional(),
  sql: z.string().nullable().optional(),
  changes: z.boolean().optional().describe('dryRun: whether the schema has changes without a migration'),
  files: z.array(z.looseObject({ file: z.string(), sql: z.string() })).optional().describe('dryRun: what would be written'),
})
const migrateOutput = z.looseObject({ applied: names.optional(), pending: z.array(z.looseObject({ name: z.string() })).optional().describe('dryRun: what would be applied'), via: z.string() })
const dryRun = z.boolean().optional().describe('Change nothing; return what would happen')

/** A name passed to a child command as one argument: never a flag. */
const argument = (description: string): z.ZodString => z.string().regex(/^[\w.][\w.-]*$/, 'letters, digits, "_", "-" and "." only; must not start with "-"').describe(description)
/** Like `argument`, for names that may be nested (`reports/monthly`). */
const pathArgument = (description: string): z.ZodString => z.string().regex(/^[\w.[][\w.[\]/-]*$/, 'a name or nested/name; must not start with "-" or "/"').describe(description)

// --- The server -----------------------------------------------------------------------------

export interface McpOptions {
  /** Register the tools that change the project (`knit_makemigrations`, `knit_migrate`, `knit_generate`, `knit_startapp`). */
  allowWrites: boolean
}

export function createKnitMcpServer(root: string, options: McpOptions): McpServer {
  const settings = resolveSettings(root)
  if (!settings) throw knitError('KNIT_E1106', 'Run `manage mcp` inside a Knit project.')
  const appDir = resolve(root, settings.settings.app)
  const layersDir = resolve(root, settings.settings.layersDir)
  const { migrationsDir, dataDir } = appPaths(appDir, settings.settings)

  const docsDir = guidesDir(root)
  const guides = listGuides(docsDir)
  const readGuide = (topic: string): { name: string, markdown: string } | undefined => {
    const wanted = topic.replace(/\.md$/, '').toLowerCase()
    const name = guides.find(g => g.toLowerCase() === wanted)
    return name && docsDir ? { name, markdown: readFileSync(guideFile(docsDir, name), 'utf8') } : undefined
  }
  const guideIndex = groupGuideNames(guides)
  const sectionNames = Object.keys(guideIndex.sections)

  /** Local layer folders named by a describe document (installed layers are named by package). */
  const layerDirsOf = (doc: Json | undefined): string[] => {
    const apps = Array.isArray(doc?.['apps']) ? doc['apps'] as unknown[] : []
    return apps
      .map(app => (isRecord(app) && typeof app['path'] === 'string' ? resolve(root, app['path']) : ''))
      .filter(dir => dir && existsSync(join(dir, 'nuxt.config.ts')))
  }
  const cacheKey = (doc: Json | undefined): string => describeCacheKey(root, { appDir, layersDir, migrationsDir, layerDirs: layerDirsOf(doc) })
  // Everything but migration status, which changes without any file changing.
  const describeCache = new KeyedCache<Json>(cacheKey, () => manageJson(['describe', '--json', '--no-migrations'], root))
  const openApiCache = new KeyedCache<Json>(() => cacheKey(undefined), () => manageJson(['openapi'], root))

  /** The describe document; `migrations` adds the current status (or a warning, like `describe`). */
  async function describe(migrations: boolean): Promise<Json> {
    const base = await describeCache.get()
    if (!migrations) return base
    const { warnings, ...rest } = base
    const known = Array.isArray(warnings) ? warnings as unknown[] : []
    try {
      const status = await manageJson(['showmigrations', '--json'], root)
      const list = Array.isArray(status['migrations']) ? status['migrations'] as unknown[] : []
      return {
        ...rest,
        migrations: list.filter(isRecord).map(m => ({ name: m['name'], applied: m['applied'] })),
        warnings: known,
      }
    }
    catch (error) {
      const reason = (error instanceof Error ? error.message : String(error)).split('\n').filter(Boolean).at(-1) ?? ''
      return { ...rest, warnings: [...known, `Migration status unavailable: ${reason}`] }
    }
  }

  const list = (doc: Json, key: string): Json[] => (Array.isArray(doc[key]) ? (doc[key] as unknown[]).filter(isRecord) : [])

  const server = new McpServer(
    { name: 'knit', version: cliVersion() },
    {
      instructions: [
        'Knit is a batteries-included full-stack TypeScript framework on Nuxt: layers are apps, Drizzle tables are models,',
        'the admin is generated, `pnpm manage` is the CLI. Start with knit_describe to learn the project',
        '(models with columns and relations, resources with permissions, routes, tasks); knit_model, knit_resource and',
        'knit_routes return one part of it, knit_openapi the REST contract. knit_docs has the how-to guides (also',
        'readable as knit://docs/{topic}), knit://agents the project\'s AGENTS.md. Run knit_check after changes, and',
        'knit_migration_plan to see what `migrate` would apply. An error with a code (KNIT_E1203) has a page that explains',
        'the fix: read knit_docs { topic: "errors/KNIT_E1203" } before guessing. When the environment seems broken, run knit_doctor.',
        'For an exact signature, import path or option, ask knit_reference ({ symbol: "defineResource" }) instead of reading Knit\'s source.',
        'With `pnpm dev` running, knit_errors, knit_outbox and knit_tasks show what the app just did: recent server errors, sent emails and task runs.',
        options.allowWrites
          ? 'Write tools are enabled: knit_generate and knit_startapp scaffold files, knit_makemigrations writes a migration'
          + ' for the current schema and knit_migrate applies pending migrations. Edit everything else with your editor.'
          : 'All tools are read-only; make changes with your editor and the CLI (`pnpm manage makemigrations`,'
            + ' `pnpm manage migrate`). Starting the server with `pnpm manage mcp --allow-writes` adds write tools.',
      ].join(' '),
    },
  )
  const readOnly = { readOnlyHint: true, openWorldHint: false }
  const writes = { readOnlyHint: false, destructiveHint: false, openWorldHint: false }

  // --- Read tools ---

  server.registerTool('knit_describe', {
    title: 'Describe the project',
    description: 'Apps (layers) with app labels, models (tables, columns, foreign keys, relations usable in `with`), admin registrations, '
      + 'resources (REST URLs, fields, permission rules), tasks, realtime channels, pages, API routes and resource endpoints, manage commands and migration status. '
      + 'Pass `section` to get one part only.',
    inputSchema: { section: z.enum(SECTIONS).optional().describe('Return only this part of the description') },
    outputSchema: describeOutput,
    annotations: readOnly,
  }, ({ section }) => attempt(async () => {
    const full = await describe(section === undefined || section === 'migrations' || section === 'warnings')
    return ok(section ? { [section]: full[section] ?? null } : full)
  }))

  server.registerTool('knit_model', {
    title: 'One model',
    description: 'Columns, foreign keys, relations, permissions and admin slug of one model, by export name (`post`), table (`blog_post`) or admin slug.',
    inputSchema: { name: z.string().describe('Export name, SQL table name or admin slug') },
    outputSchema: modelOutput,
    annotations: readOnly,
  }, ({ name }) => attempt(async () => {
    const models = list(await describe(false), 'models')
    const model = models.find(m => m['export'] === name || m['table'] === name || m['admin'] === name)
    return model ? ok(model) : fail(`No model "${name}". Known: ${models.map(m => String(m['export'])).join(', ')}`)
  }))

  server.registerTool('knit_resource', {
    title: 'One resource',
    description: 'One REST resource (`defineResource`) by slug or table: visible fields, writable fields, the permission rule of each action, '
      + 'filter and search fields, and its endpoints with methods.',
    inputSchema: { slug: z.string().describe('Resource slug (`posts`) or SQL table name (`blog_post`)') },
    outputSchema: resourceOutput,
    annotations: readOnly,
  }, ({ slug }) => attempt(async () => {
    const doc = await describe(false)
    const resources = list(doc, 'resources')
    const resource = resources.find(r => r['slug'] === slug) ?? resources.find(r => r['table'] === slug)
    if (!resource) return fail(`No resource "${slug}". Known: ${resources.map(r => String(r['slug'])).join(', ') || '(none)'}`)
    const routes = isRecord(doc['routes']) ? list(doc['routes'], 'resources') : []
    const endpoints = routes
      .filter(r => r['resource'] === resource['slug'])
      .map(({ resource: _slug, ...endpoint }) => endpoint)
    return ok({ ...resource, endpoints })
  }))

  server.registerTool('knit_routes', {
    title: 'Routes',
    description: 'Pages (path, file, layer), server API routes (method, path, file) and resource endpoints (method, path, action, permission). '
      + 'Pass `kind` to get one list.',
    inputSchema: { kind: z.enum(ROUTE_KINDS).optional().describe('Only pages, api or resources') },
    outputSchema: routesOutput,
    annotations: readOnly,
  }, ({ kind }) => attempt(async () => {
    const doc = await describe(false)
    const routes = isRecord(doc['routes']) ? doc['routes'] : {}
    return ok(kind ? { [kind]: routes[kind] ?? [] } : routes)
  }))

  server.registerTool('knit_openapi', {
    title: 'OpenAPI document',
    description: 'The OpenAPI 3.1 document of the project\'s resources (what `<prefix>/openapi.json` serves): paths, parameters, '
      + 'request and response schemas, and each operation\'s permission in `x-knit-permission`. No running server needed.',
    outputSchema: openApiOutput,
    annotations: readOnly,
  }, () => attempt(async () => ok(await openApiCache.get())))

  server.registerTool('knit_check', {
    title: 'Check the project',
    description: 'Runs `pnpm manage check`: schema clashes and app prefixes, admin field names, layers missing from extends, '
      + 'pending migrations, admin user. `deploy: true` adds production settings checks. Run it after changes.',
    inputSchema: { deploy: z.boolean().optional().describe('Also check production settings') },
    outputSchema: checkOutput,
    annotations: readOnly,
  }, ({ deploy }) => attempt(async () => ok(await manageJson(['check', '--json', ...(deploy ? ['--deploy'] : [])], root, true))))

  server.registerTool('knit_doctor', {
    title: 'Check the machine and the project',
    description: 'Runs `pnpm manage doctor`: Node and pnpm versions, installed packages, one drizzle-orm, stale generated types, '
      + 'env files, the database (PGlite lock, dev server, Postgres reachability), ports, uncommitted migrations, then every '
      + '`check`. Use it when something "doesn\'t work" before reading code. Slower than knit_check.',
    inputSchema: {},
    outputSchema: checkOutput,
    annotations: readOnly,
  }, () => attempt(async () => ok(await manageJson(['doctor', '--json'], root, true))))

  server.registerTool('knit_migrations', {
    title: 'Migration status',
    description: 'Every migration and whether it is applied (works while `pnpm dev` runs).',
    outputSchema: migrationsOutput,
    annotations: readOnly,
  }, () => attempt(async () => ok(await manageJson(['showmigrations', '--json'], root))))

  server.registerTool('knit_migration_plan', {
    title: 'Pending migrations',
    description: 'The migrations `pnpm manage migrate` would apply, in order, each with its SQL statements. Applies nothing.',
    outputSchema: migrationPlanOutput,
    annotations: readOnly,
  }, () => attempt(async () => ok(await manageJson(['migrate', '--plan', '--json'], root))))

  server.registerTool('knit_pending_migration_sql', {
    title: 'Preview makemigrations',
    description: 'The SQL `pnpm manage makemigrations` would generate for the current schema, without writing anything. '
      + '`changes` is false (and `files` empty) when the migrations match the schema.',
    outputSchema: pendingSqlOutput,
    annotations: readOnly,
  }, () => attempt(async () => ok(await manageJson(['makemigrations', '--dry-run', '--json'], root))))

  server.registerTool('knit_sqlmigrate', {
    title: 'SQL of a migration',
    description: 'The SQL statements of one migration, by name or number (`0003`).',
    inputSchema: { name: argument('Migration name or number, e.g. 0003') },
    outputSchema: migrationSqlOutput,
    annotations: readOnly,
  }, ({ name }) => attempt(async () => ok(await manageJson(['sqlmigrate', name, '--json'], root))))

  server.registerTool('knit_reference', {
    title: 'Knit API reference',
    description: 'Exact signature, import path, parameters, options and example of a Knit function, type, component, setting or '
      + 'command, from the reference generated from the source of the installed version. `symbol` for an exact name '
      + '(defineResource, useModel, KnitModelForm, NUXT_KNIT_TASKS_BACKEND, makemigrations); `query` to search names and summaries.',
    inputSchema: {
      symbol: z.string().optional().describe('Exact name, e.g. defineResource'),
      query: z.string().optional().describe('Words to search for, e.g. "permission rule"'),
    },
    outputSchema: referenceOutput,
    annotations: readOnly,
  }, ({ symbol, query }) => attempt(async () => {
    const data = readReference(docsDir)
    if (!data) return fail('No API reference found (docs/reference/reference.json in @knit-framework/core). Update @knit-framework/core.')
    const matches = searchReference(data, { symbol, query })
    if (!matches.length) return fail(`Nothing in the reference matches ${symbol ? `"${symbol}"` : `"${query ?? ''}"`}. Try { "query": "<words>" }, or knit_docs for the guides.`)
    return ok({ matches: matches.slice(0, 10), ...(matches.length > 10 ? { hint: `${matches.length - 10} more; narrow the query.` } : {}) })
  }))

  // What the running dev server did recently: only that process knows, so these read it over the
  // dev bridge (`<dataDir>.dev.json`). Without `pnpm dev` they say so instead of failing.
  const notRunning = { running: false, hint: 'No dev server is running for this project. Start `pnpm dev`, reproduce the problem, then call this again.' }
  const recentTool = (name: 'knit_errors' | 'knit_outbox' | 'knit_tasks', kind: 'errors' | 'outbox' | 'tasks', title: string, description: string): void => {
    server.registerTool(name, {
      title,
      description,
      inputSchema: { limit: z.number().int().min(1).max(100).optional().describe('How many, newest first (default 20)') },
      outputSchema: z.looseObject({ running: z.boolean(), hint: z.string().optional() }),
      annotations: readOnly,
    }, ({ limit }) => attempt(async () => {
      // Loaded on use: the bridge module pulls in the database code, which the MCP server otherwise never loads.
      const { readDevServerRecent } = await import('../dev-bridge')
      const result = await readDevServerRecent<Record<string, unknown>>({ dataDir }, kind)
      if (!result) return ok(notRunning)
      const trimmed = Object.fromEntries(Object.entries(result).map(([key, value]) => [key, Array.isArray(value) && key !== 'queue' ? value.slice(0, limit ?? 20) : value]))
      return ok({ running: true, ...trimmed })
    }))
  }
  recentTool('knit_errors', 'errors', 'Recent server errors', 'Errors (5xx) the running dev server logged, newest first: method, path, status, message, stack, the hint Knit printed and the error code (read its page with knit_docs { topic: "errors/<code>" }). Use it after a request fails.')
  recentTool('knit_outbox', 'outbox', 'Recent emails', 'Emails the running dev server sent, from every mailer (console, smtp, memory), newest first, with subject, recipients and body: e.g. the link in a password-reset or verification email.')
  recentTool('knit_tasks', 'tasks', 'Background tasks', 'Task runs in the running dev server (name, attempt, ok, duration, error), and with the database backend the queue: counts per status and the pending, running and failed rows.')

  server.registerTool('knit_docs', {
    title: 'Knit guides',
    description: `Knit's guides (Markdown). Without \`topic\`, lists them. Topics: ${guideIndex.guides.join(', ')}.`
      + (sectionNames.length ? ` Sections, read as "<section>/<page>": ${sectionNames.map(name => `${name} (${guideIndex.sections[name]?.length ?? 0} pages)`).join(', ')}.` : ''),
    inputSchema: { topic: z.string().optional().describe('Guide name, e.g. models, admin, testing; a page in a section, e.g. errors/KNIT_E1203') },
    outputSchema: docsOutput,
    annotations: readOnly,
  }, ({ topic }) => attempt(async () => {
    // The Knit version the guides describe: the installed @knit-framework/core (its docs/ sit next to its
    // package.json), or packages/core's in the Knit repository (whose guides are <root>/docs).
    const versionFile = docsDir ? [join(docsDir, '../packages/core/package.json'), join(docsDir, '../package.json')].find(file => existsSync(file)) : undefined
    const version = versionFile ? (JSON.parse(readFileSync(versionFile, 'utf8')) as { version?: string }).version ?? 'unknown' : 'unknown'
    if (!topic) return ok({ ...guideIndex, version, hint: `These guides describe Knit ${version} (the installed version). Call knit_docs with a topic, e.g. { "topic": "models" }; a section's overview, e.g. { "topic": "errors" }, lists its pages.` })
    const guide = readGuide(topic)
    if (!guide) return fail(`No guide "${topic}". Guides: ${guideIndex.guides.join(', ')}${sectionNames.length ? `; sections: ${sectionNames.join(', ')}` : ''}`)
    // The text is the guide itself: Markdown reads better than Markdown inside a JSON string.
    return ok({ topic: guide.name, version, markdown: guide.markdown }, `<!-- Knit ${version} docs -->\n${guide.markdown}`)
  }))

  // --- Write tools (opt-in) ---

  if (options.allowWrites) {
    const afterWrite = async (run: () => Promise<Json>): Promise<ToolResult> => attempt(async () => {
      try {
        return ok(await run())
      }
      finally {
        describeCache.invalidate()
        openApiCache.invalidate()
      }
    })

    server.registerTool('knit_makemigrations', {
      title: 'Write a migration',
      description: 'Runs `pnpm manage makemigrations`: writes one migration for the difference between the schema and the existing migrations. '
        + '`created` is null when there is nothing to do. Preview first with knit_pending_migration_sql; undo an unapplied one with `pnpm manage removemigration`. '
        + 'A renamed column or table cannot be answered here: split the change (add, migrate, then remove).',
      inputSchema: { name: argument('Migration name, e.g. add_post_tags').optional(), dryRun },
      outputSchema: makemigrationsOutput,
      annotations: writes,
    }, ({ name, dryRun: preview }) => afterWrite(() => manageJson(['makemigrations', ...(name ? ['--name', name] : []), ...(preview ? ['--dry-run'] : []), '--json'], root)))

    server.registerTool('knit_migrate', {
      title: 'Apply migrations',
      description: 'Runs `pnpm manage migrate`: applies the pending migrations in one transaction (through `pnpm dev` when it is running). '
        + 'See what would run with knit_migration_plan.',
      inputSchema: { dryRun },
      outputSchema: migrateOutput,
      annotations: writes,
    }, ({ dryRun: preview }) => afterWrite(() => manageJson(['migrate', ...(preview ? ['--plan'] : []), '--json'], root)))

    server.registerTool('knit_generate', {
      title: 'Generate a file',
      description: 'Runs `pnpm manage generate <kind> <app> <name>`: scaffolds a resource, task, channel, command, test or page in an app (layer). '
        + 'Never overwrites existing files. A running `pnpm dev` picks the new file up by itself. '
        + '`policy` instead appends a row-level policy for the model named by `name` (its export, e.g. `shopItem`) to the app\'s schema.ts.',
      inputSchema: {
        kind: z.enum(GENERATE_KINDS).describe('What to scaffold'),
        app: argument('The app (layer folder name), e.g. blog'),
        name: pathArgument('Name of the new resource, task, channel, command, test or page; for a policy, the model'),
        table: argument('For a resource: the export name of its table in the app\'s schema.ts').optional(),
        organization: z.boolean().optional().describe('For a policy: scope the rows to the active organization (the model needs an organizationId column)'),
        dryRun,
      },
      outputSchema: open,
      annotations: writes,
    }, ({ kind, app, name, table, organization, dryRun: preview }) => afterWrite(() => manageJson(['generate', kind, app, name, ...(table ? ['--table', table] : []), ...(organization ? ['--organization'] : []), ...(preview ? ['--dry-run'] : []), '--json'], root)))

    server.registerTool('knit_startapp', {
      title: 'Create an app',
      description: 'Runs `pnpm manage startapp <name>`: scaffolds a new app (layer) and adds it to the app\'s `extends`. A running `pnpm dev` restarts itself and picks it up.',
      inputSchema: { name: argument('App name, e.g. shop'), dryRun },
      outputSchema: open,
      annotations: writes,
    }, ({ name, dryRun: preview }) => afterWrite(() => manageJson(['startapp', name, ...(preview ? ['--dry-run'] : []), '--json'], root)))
  }

  // --- Resources ---

  server.registerResource('describe', 'knit://describe', {
    title: 'Project description',
    description: 'The full `pnpm manage describe --json` document: apps, models, admin, resources, tasks, channels, routes, commands, migrations.',
    mimeType: 'application/json',
  }, async uri => ({
    contents: [{ uri: uri.href, mimeType: 'application/json', text: JSON.stringify(await describe(true), null, 2) }],
  }))

  // `{+topic}`: reserved expansion, so a topic may contain `/` (`knit://docs/errors/KNIT_E1203`).
  server.registerResource('docs', new ResourceTemplate('knit://docs/{+topic}', {
    list: () => ({
      resources: guides.map(name => ({
        uri: `knit://docs/${name}`,
        name: `docs/${name}`,
        title: docsDir ? guideTitle(docsDir, name) : name,
        mimeType: 'text/markdown',
      })),
    }),
    complete: { topic: value => guides.filter(g => g.toLowerCase().startsWith(value.toLowerCase())) },
  }), {
    title: 'Knit guides',
    description: 'One of Knit\'s guides, by name (the same text knit_docs returns).',
    mimeType: 'text/markdown',
  }, (uri, variables) => {
    const topic = variables['topic']
    const guide = readGuide(decodeURIComponent(Array.isArray(topic) ? (topic[0] ?? '') : (topic ?? '')))
    if (!guide) throw knitError('KNIT_E2001', `No guide at ${uri.href}. Guides: ${guides.join(', ')}`)
    return { contents: [{ uri: uri.href, mimeType: 'text/markdown', text: guide.markdown }] }
  })

  const agentsFile = join(root, 'AGENTS.md')
  if (existsSync(agentsFile)) {
    server.registerResource('agents', 'knit://agents', {
      title: 'AGENTS.md',
      description: 'The project\'s own instructions for coding agents (AGENTS.md at the project root).',
      mimeType: 'text/markdown',
    }, uri => ({
      contents: [{ uri: uri.href, mimeType: 'text/markdown', text: readFileSync(agentsFile, 'utf8') }],
    }))
  }

  return server
}

export default defineCommand({
  meta: {
    name: 'mcp',
    description: 'Run a Model Context Protocol server (stdio) that describes this project to coding agents.',
  },
  args: {
    'allow-writes': {
      type: 'boolean',
      description: 'Also offer tools that change the project: knit_makemigrations, knit_migrate, knit_generate, knit_startapp',
      default: false,
    },
  },
  async run({ args }) {
    const settings = resolveSettings(process.cwd())
    if (!settings) throw knitError('KNIT_E1106', 'Run `manage mcp` inside a Knit project.')
    const server = createKnitMcpServer(settings.root, { allowWrites: args['allow-writes'] })
    await server.connect(new StdioServerTransport())
    // Keep running until the client closes stdin.
    await new Promise<void>(resolvePromise => process.stdin.once('close', resolvePromise))
  },
})
