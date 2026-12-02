import { existsSync, readdirSync } from 'node:fs'
import { basename, join, relative, resolve } from 'pathe'
import { knitError } from '../shared/errors'

/** Minimal structural shape of a Nuxt layer (subset of `NuxtConfigLayer`). */
export interface LayerLike {
  cwd: string
  config: {
    rootDir?: string
    serverDir?: string
    /** Source dir (`app/` in Nuxt 4), absolute or relative to `rootDir`. */
    srcDir?: string
    name?: string
    /** Knit layer options; `app` sets the layer's app label(s). */
    knit?: { app?: string | string[], spa?: boolean } | undefined
  }
  /** c12 layer metadata (`$meta` in the layer's nuxt.config). */
  meta?: { name?: string }
}

export interface DiscoveredSchema {
  /** Stable identifier for the layer (its configured `name`, or its directory name). */
  layer: string
  /** JS-safe identifier used for namespace imports in the generated barrel. */
  identifier: string
  /** Absolute path to the layer's root directory. */
  rootDir: string
  /** Absolute path to the layer's `server/database/schema.ts`. */
  schemaPath: string
  /**
   * App label(s): table names start with `<label>_`, and permissions
   * are `<label>.<action>_<model>`. From `knit: { app }`, else the layer name in snake_case.
   */
  apps: string[]
}

const APP_LABEL_RE = /^[a-z][a-z0-9_]*[a-z0-9]$|^[a-z]$/

/** `example-blog` → `example_blog`, `@acme/shop-orders` → `shop_orders`. */
export function toAppLabel(name: string): string {
  return name
    .replace(/^@[^/]+\//, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^[_\d]+|_+$/g, '')
}

/** A layer's display name: `$meta.name`, its configured `name`, or its directory name. */
export function layerName(layer: LayerLike): string {
  return layer.meta?.name ?? layer.config.name ?? basename(resolve(layer.config.rootDir ?? layer.cwd))
}

/** A layer's app labels: `knit: { app: 'blog' }` (or a list), else its name in snake_case. */
export function layerAppLabels(layer: LayerLike): string[] {
  const name = layerName(layer)
  const configured = layer.config.knit?.app
  const labels = configured === undefined ? [toAppLabel(name)] : Array.isArray(configured) ? configured : [configured]
  for (const label of labels) {
    if (!APP_LABEL_RE.test(label)) {
      throw knitError('KNIT_E1101',
        `[knit] Layer "${name}" has an invalid app label "${label}": use lowercase letters, digits and _ `
        + '(e.g. `knit: { app: \'shop\' }` in the layer\'s nuxt.config.ts).',
      )
    }
  }
  return labels
}

export const SCHEMA_RELATIVE_PATH = 'database/schema.ts'

function toIdentifier(name: string, index: number): string {
  const cleaned = name.replace(/[^\w$]/g, '_').replace(/^(\d)/, '_$1')
  return `layer_${index}_${cleaned}`
}

/**
 * Scans Nuxt layers for `server/database/schema.ts`.
 *
 * Nuxt orders `_layers` as [app, ...extends (in declared order, each followed by its own
 * extends)]. We move the consuming app to the end so the result is in install
 * order: `@knit-framework/core` first, then feature layers, then the project itself.
 */
export function discoverLayerSchemas(layers: readonly LayerLike[]): DiscoveredSchema[] {
  const seen = new Set<string>()
  const found: DiscoveredSchema[] = []

  const ordered = layers.length > 1 ? [...layers.slice(1), layers[0]!] : [...layers]
  for (const layer of ordered) {
    const rootDir = resolve(layer.config.rootDir ?? layer.cwd)
    const serverDir = layer.config.serverDir ? resolve(rootDir, layer.config.serverDir) : join(rootDir, 'server')
    const schemaPath = join(serverDir, SCHEMA_RELATIVE_PATH)

    if (seen.has(schemaPath) || !existsSync(schemaPath)) continue
    seen.add(schemaPath)

    const name = layerName(layer)
    found.push({ layer: name, identifier: toIdentifier(name, found.length), rootDir, schemaPath, apps: layerAppLabels(layer) })
  }

  // Two apps with one label would share permissions and admin groups.
  const owners = new Map<string, string>()
  for (const s of found) {
    for (const label of s.apps) {
      const owner = owners.get(label)
      if (owner) {
        throw knitError('KNIT_E1102',
          `[knit] App label "${label}" is used by layers "${owner}" and "${s.layer}". `
          + 'Give one of them another label with `knit: { app: \'…\' }` in its nuxt.config.ts.',
        )
      }
      owners.set(label, s.layer)
    }
  }
  return found
}

/** Every app label of the project, in install order. */
export function appLabelsOf(schemas: readonly DiscoveredSchema[]): string[] {
  return schemas.flatMap(s => s.apps)
}

/** The labels as a TypeScript union of string literals (`'auth' | 'blog'`); `string` without labels. */
export function renderLabelUnion(labels: readonly string[]): string {
  return labels.length ? [...new Set(labels)].map(label => JSON.stringify(label)).join(' | ') : 'string'
}

/**
 * The `#knit/apps` module: registers the app labels when it is evaluated. The schema and
 * admin barrels import it first, so labels are known before any `admin.ts` registers a model.
 */
export function renderAppsModule(labels: readonly string[], authTypesPath: string): string {
  return [
    '// Generated by @knit-framework/core — do not edit.',
    `import { setAppLabels } from ${JSON.stringify(toImportPath(authTypesPath))}`,
    '',
    `export const appLabels = ${JSON.stringify(labels)}`,
    'setAppLabels(appLabels)',
    '',
  ].join('\n')
}

/** Strips the `.ts` extension so generated imports work for both bundlers and `tsc`. */
export function toImportPath(path: string): string {
  return path.replace(/\.ts$/, '')
}

/** Renders the unified schema barrel that merges every layer's tables. */
// Generated barrels must be valid JavaScript as well as TypeScript: in `nuxt build` the build dir
// lives under node_modules/.cache, where Nitro does not transpile TypeScript syntax.
export function renderSchemaBarrel(
  schemas: readonly DiscoveredSchema[],
  paths: { apps: string, schemaCheck: string },
): string {
  const lines = [
    '// Generated by @knit-framework/core — do not edit.',
    '// Aggregates every layer\'s server/database/schema.ts into one Drizzle schema.',
    '',
    `import ${JSON.stringify(toImportPath(paths.apps))}`,
    `import { checkLayerSchemas } from ${JSON.stringify(toImportPath(paths.schemaCheck))}`,
  ]
  for (const s of schemas) lines.push(`export * from ${JSON.stringify(toImportPath(s.schemaPath))}`)
  lines.push('')
  for (const s of schemas) lines.push(`import * as ${s.identifier} from ${JSON.stringify(toImportPath(s.schemaPath))}`)
  lines.push('')
  lines.push('/** Each layer\'s schema module, keyed by layer name. */')
  lines.push('export const schemasByLayer = {')
  for (const s of schemas) lines.push(`  ${JSON.stringify(s.layer)}: ${s.identifier},`)
  lines.push('}')
  lines.push('')
  lines.push('export const schemaLayers = ' + JSON.stringify(schemas.map(s => s.layer)))
  lines.push('')
  lines.push('/**')
  lines.push(' * Flat merged schema (tables, relations, enums) — what Drizzle receives. `checkLayerSchemas`')
  lines.push(' * fails loudly when two layers export the same name or table, or a table lacks its app prefix.')
  lines.push(' */')
  lines.push('export const knitSchema = checkLayerSchemas([')
  for (const s of schemas) lines.push(`  { layer: ${JSON.stringify(s.layer)}, apps: ${JSON.stringify(s.apps)}, module: ${s.identifier} },`)
  lines.push('], {')
  for (const s of schemas) lines.push(`  ...${s.identifier},`)
  lines.push('})')
  lines.push('')
  return lines.join('\n')
}

export interface DiscoveredAdmin {
  layer: string
  rootDir: string
  adminPath: string
}

export const ADMIN_FILENAME = 'admin.ts'

/** Finds each layer's root-level `admin.ts`, in install order. */
export function discoverLayerAdmins(layers: readonly LayerLike[]): DiscoveredAdmin[] {
  const ordered = layers.length > 1 ? [...layers.slice(1), layers[0]!] : [...layers]
  const seen = new Set<string>()
  const found: DiscoveredAdmin[] = []
  for (const layer of ordered) {
    const rootDir = resolve(layer.config.rootDir ?? layer.cwd)
    const adminPath = join(rootDir, ADMIN_FILENAME)
    if (seen.has(adminPath) || !existsSync(adminPath)) continue
    seen.add(adminPath)
    found.push({ layer: layerName(layer), rootDir, adminPath })
  }
  return found
}

/** Each layer's folder of admin components, relative to its source dir (`app/`). */
export const ADMIN_COMPONENTS_DIR = 'admin'

/** One `.vue` file in a layer's `app/admin/` folder. */
export interface DiscoveredAdminComponent {
  /** The layer it comes from. */
  layer: string
  /** Absolute path of the `.vue` file. */
  path: string
  /** The registered component name, e.g. `AdminWordCountCard`. */
  name: string
}

/** A layer's `app/admin/` folder. */
export function layerAdminComponentsDir(layer: LayerLike): string {
  const rootDir = resolve(layer.config.rootDir ?? layer.cwd)
  return join(resolve(rootDir, layer.config.srcDir ?? 'app'), ADMIN_COMPONENTS_DIR)
}

/** `word-count_card` → `['word', 'count', 'card']`, `WordCountCard` → `['Word', 'Count', 'Card']`. */
function splitWords(value: string): string[] {
  return value.split(/[^A-Za-z0-9]+/).flatMap(part => part.match(/[A-Z]+(?![a-z])|[A-Z]?[a-z0-9]+|[A-Z]/g) ?? [])
}

const pascal = (words: string[]): string => words.map(w => w.charAt(0).toUpperCase() + w.slice(1)).join('')

/**
 * The name Nuxt registers an `app/admin/` component under (prefix `Admin`, subfolders prefix the
 * name, and a file name that repeats the prefix isn't doubled): `WordCountCard.vue` →
 * `AdminWordCountCard`, `cards/Stats.vue` → `AdminCardsStats`, `AdminStats.vue` → `AdminStats`.
 */
export function adminComponentNameFromFile(relativePath: string): string {
  const segments = relativePath.replace(/\\/g, '/').replace(/\.vue$/, '').split('/').filter(Boolean)
  const file = splitWords(segments.pop() ?? '')
  const prefix = ['Admin', ...segments.map(s => pascal(splitWords(s)))]
  const fileContent = file.join('/').toLowerCase()
  let keep = prefix.length
  const matched: string[] = []
  for (let index = prefix.length - 1; index >= 0; index--) {
    matched.unshift(...splitWords(prefix[index]!).map(p => p.toLowerCase()))
    const content = matched.join('/')
    if (fileContent === content || fileContent.startsWith(`${content}/`)) keep = index
  }
  return pascal([...prefix.slice(0, keep), ...file])
}

function vueFiles(dir: string, base = dir): string[] {
  if (!existsSync(dir)) return []
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return vueFiles(path, base)
    return entry.isFile() && entry.name.endsWith('.vue') ? [path] : []
  })
}

/** Every layer's `app/admin/**\/*.vue`, with the names they are registered under. */
export function discoverAdminComponents(layers: readonly LayerLike[]): DiscoveredAdminComponent[] {
  const seen = new Set<string>()
  const found: DiscoveredAdminComponent[] = []
  for (const layer of layers) {
    const dir = layerAdminComponentsDir(layer)
    if (seen.has(dir)) continue
    seen.add(dir)
    for (const path of vueFiles(dir)) {
      found.push({ layer: layerName(layer), path, name: adminComponentNameFromFile(relative(dir, path)) })
    }
  }
  return found
}

/**
 * Names taken by components in each layer's `app/components/admin/` (core's admin UI among them):
 * an `app/admin/` component with one of these names would clash with it.
 */
export function componentsAdminDirNames(layers: readonly LayerLike[]): string[] {
  const names = new Set<string>()
  for (const layer of layers) {
    const rootDir = resolve(layer.config.rootDir ?? layer.cwd)
    const dir = join(resolve(rootDir, layer.config.srcDir ?? 'app'), 'components', ADMIN_COMPONENTS_DIR)
    for (const path of vueFiles(dir)) names.add(adminComponentNameFromFile(relative(dir, path)))
  }
  return [...names]
}

/** Side-effect imports of every layer's `admin.ts`, loaded by a Nitro plugin at startup. */
export function renderAdminBarrel(admins: readonly DiscoveredAdmin[], appsModulePath?: string): string {
  return [
    '// Generated by @knit-framework/core — do not edit.',
    '// Imports every layer\'s admin.ts so their registerAdminModel() calls run.',
    '',
    // App labels first: registerAdminModel() derives each model's app from them.
    ...(appsModulePath ? [`import ${JSON.stringify(toImportPath(appsModulePath))}`] : []),
    ...admins.map(a => `import ${JSON.stringify(toImportPath(a.adminPath))}`),
    '',
    `export const adminLayers = ${JSON.stringify(admins.map(a => a.layer))}`,
    '',
  ].join('\n')
}
