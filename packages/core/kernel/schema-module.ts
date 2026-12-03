import { addServerHandler, addServerImports, addTemplate, addTypeTemplate, createResolver, defineNuxtModule, updateTemplates, useLogger } from '@nuxt/kit'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, relative, resolve } from 'pathe'
import { DEV_BRIDGE_RECENT_ROUTES, DEV_BRIDGE_ROUTE, devBridgeFile, type DevBridgeInfo } from '../shared/dev-bridge'
import { DEFAULT_DATA_DIR, MIGRATIONS_ASSETS } from './constants'
import { DEFAULT_SETTINGS, resolveSettings } from './settings'
import {
  ADMIN_FILENAME,
  appLabelsOf,
  renderLabelUnion,
  discoverLayerAdmins,
  discoverLayerSchemas,
  layerAdminComponentsDir,
  renderAdminBarrel,
  renderAppsModule,
  renderSchemaBarrel,
  SCHEMA_RELATIVE_PATH,
  type DiscoveredAdmin,
  type DiscoveredSchema,
} from './discover'

export interface KnitSchemaModuleOptions {
  /** Alias under which the merged schema is importable. */
  alias: string
}

const BARREL_FILENAME = 'knit/schema.ts'
const ADMIN_BARREL_FILENAME = 'knit/admin.ts'
const ADMIN_ALIAS = '#knit/admin'
const APPS_FILENAME = 'knit/apps.ts'
const APPS_ALIAS = '#knit/apps'
const TYPES_FILENAME = 'types/knit-schema.d.ts'

export default defineNuxtModule<KnitSchemaModuleOptions>({
  meta: {
    name: '@knit-framework/core/schema',
    configKey: 'knitSchema',
  },
  defaults: {
    alias: '#knit/schema',
  },
  setup(options, nuxt) {
    const logger = useLogger('knit:schema')
    const { resolve: resolveCore } = createResolver(import.meta.url)
    // Resolve through core's own files: under pnpm's strict layout the consuming app may not
    // be able to resolve `drizzle-orm` / `@electric-sql/pglite` itself.
    const coreDbModule = resolveCore('../server/lib/db.ts')
    const authTypesPath = resolveCore('../shared/auth.ts')
    const schemaCheckPath = resolveCore('./schema-check.ts')
    const projectTypesPath = resolveCore('../shared/knit-types.ts')
    let schemas: DiscoveredSchema[] = []
    let admins: DiscoveredAdmin[] = []

    const refresh = (): void => {
      schemas = discoverLayerSchemas(nuxt.options._layers)
      admins = discoverLayerAdmins(nuxt.options._layers)
    }
    refresh()

    logger.info(
      `Discovered ${schemas.length} layer schema(s): ${schemas.map(s => s.layer).join(', ') || '(none)'}; `
      + `admin: ${admins.map(a => a.layer).join(', ') || '(none)'}`,
    )

    // App labels, registered when this module is evaluated: on the
    // server before any admin.ts runs (the barrels import it first), in the browser by a plugin.
    const appsModule = addTemplate({
      filename: APPS_FILENAME,
      write: true,
      getContents: () => renderAppsModule(appLabelsOf(schemas), authTypesPath),
    })

    // 1. Real file on disk so Nitro (Rollup), Vite and vue-tsc all resolve it identically.
    const barrel = addTemplate({
      filename: BARREL_FILENAME,
      write: true,
      getContents: () => renderSchemaBarrel(schemas, { apps: appsModule.dst, schemaCheck: schemaCheckPath }),
    })

    // Server-only: every layer's admin.ts, imported for its registerAdminModel() side effects.
    const adminBarrel = addTemplate({
      filename: ADMIN_BARREL_FILENAME,
      write: true,
      getContents: () => renderAdminBarrel(admins, appsModule.dst),
    })

    nuxt.options.alias[options.alias] = barrel.dst
    nuxt.options.alias[ADMIN_ALIAS] = adminBarrel.dst
    nuxt.options.alias[APPS_ALIAS] = appsModule.dst
    nuxt.hook('nitro:config', (nitroConfig) => {
      nitroConfig.alias ||= {}
      nitroConfig.alias[options.alias] = barrel.dst
      nitroConfig.alias[ADMIN_ALIAS] = adminBarrel.dst
      nitroConfig.alias[APPS_ALIAS] = appsModule.dst
      // Nitro treeshakes modules as side-effect-free by default, which would drop the bare
      // `import "<layer>/admin"` statements; admin.ts exists purely for its side effects.
      nitroConfig.moduleSideEffects ||= []
      // The barrel itself too: in `nuxt build` it lives under node_modules/.cache, which Nitro
      // otherwise treats as side-effect-free.
      nitroConfig.moduleSideEffects.push(adminBarrel.dst, appsModule.dst, ...admins.map(a => a.adminPath))
    })

    // Each layer's `app/admin/` folder holds components the admin resolves by name at runtime
    // (custom widgets, list cells, edit-page panels, dashboard cards): `WordCountCard.vue` →
    // `<AdminWordCountCard>`, registered globally so `resolveComponent()` finds it.
    nuxt.hook('components:dirs', (dirs) => {
      for (const layer of nuxt.options._layers) {
        const path = layerAdminComponentsDir(layer)
        if (existsSync(path) && !dirs.some(d => typeof d !== 'string' && d.path === path)) dirs.push({ path, prefix: 'Admin', global: true })
      }
    })

    // 2. Virtual type declarations: a global `Knit` namespace describing the merged schema
    //    and the typed database, available in app, server, shared and node contexts.
    //    (`#knit/schema` itself is typed via the alias → tsconfig `paths`.)
    addTypeTemplate(
      {
        filename: TYPES_FILENAME,
        getContents: ({ nuxt }) => {
          const fromTypes = (p: string): string =>
            './' + relative(resolve(nuxt.options.buildDir, 'types'), p).replace(/\.ts$/, '')
          const barrelImport = fromTypes(barrel.dst)
          const types = `import('${fromTypes(projectTypesPath)}')`
          return [
            '// Generated by @knit-framework/core — do not edit.',
            'declare global {',
            '  namespace Knit {',
            `    /** Merged Drizzle schema of all layers: ${schemas.map(s => s.layer).join(', ')} */`,
            `    type Schema = typeof import('${barrelImport}')['knitSchema']`,
            `    type SchemasByLayer = typeof import('${barrelImport}')['schemasByLayer']`,
            `    type LayerName = keyof SchemasByLayer`,
            `    type Database = import('${fromTypes(coreDbModule)}').KnitDatabase<Schema>`,
            '    /** The project\'s app labels. */',
            `    type AppLabel = ${types}.KnitAppLabel`,
            '    /** Every model permission: `<label>.<view|add|change|delete>_<model>`. */',
            `    type Permission = ${types}.KnitPermission`,
            '    /** What permission parameters accept: `Permission`, or any string (custom permissions). */',
            `    type PermissionInput = ${types}.KnitPermissionInput`,
            '    /** Tasks by name: `Knit.Tasks[\'blog.stats\'][\'payload\' | \'result\']`. */',
            `    type Tasks = ${types}.KnitTasks`,
            `    type TaskName = ${types}.KnitTaskName`,
            '    /** Realtime channels by pattern, with their `{param}` types. */',
            `    type Channels = ${types}.KnitChannels`,
            `    type ChannelPattern = ${types}.KnitChannelPattern`,
            '    /** A concrete channel name (matches a declared pattern). */',
            `    type ChannelName = ${types}.KnitChannelName`,
            '    /** Public resources by slug: `Knit.Resources[\'comments\'][\'table\' | \'row\' | \'input\' | \'filterFields\']`. */',
            `    type Resources = ${types}.KnitResources`,
            `    type ResourceSlug = ${types}.KnitResourceSlug`,
            '  }',
            '}',
            '',
            // The inputs every project-wide type is derived from (see shared/knit-types.ts).
            `declare module '${fromTypes(projectTypesPath)}' {`,
            '  interface KnitProjectTypes {',
            `    appLabel: ${renderLabelUnion(appLabelsOf(schemas))}`,
            '    schema: Knit.Schema',
            '  }',
            '}',
            '',
            'export {}',
            '',
          ].join('\n')
        },
      },
      { nuxt: true, nitro: true, shared: true, node: true },
    )

    // 3. Make the schema tables auto-importable on the server as `tables.<name>`.
    addServerImports([{ name: '*', as: 'tables', from: barrel.dst }])

    // 4. Default PGlite data directory lives in the consuming app .
    const knit = nuxt.options.runtimeConfig.knit
    // Relative paths resolve against the app folder at runtime (see server/utils/paths.ts), so a
    // build copied to another machine or folder doesn't point at the build machine's disk.
    knit.dataDir ||= DEFAULT_DATA_DIR
    // Only `nuxt dev` uses it; builds carry no build-machine paths.
    knit.rootDir = nuxt.options.dev ? nuxt.options.rootDir : ''

    // Migrations ship inside the build as Nitro server assets (`assets:knit-migrations`); in dev
    // they are read live from the folder. NUXT_KNIT_MIGRATIONS_DIR reads a folder instead.
    const settings = resolveSettings(nuxt.options.rootDir)?.settings ?? DEFAULT_SETTINGS
    const migrationsDir = resolve(nuxt.options.rootDir, settings.migrationsDir)
    nuxt.hook('nitro:config', (nitroConfig) => {
      nitroConfig.serverAssets ||= []
      // The journal and the SQL; drizzle-kit's snapshots are only needed by `makemigrations`.
      nitroConfig.serverAssets.push({ baseName: MIGRATIONS_ASSETS, dir: migrationsDir, ignore: ['meta/*_snapshot.json'] })
    })

    // Dev bridge (shared/dev-bridge.ts): `manage` commands reach this dev server while it holds PGlite.
    const devToken = nuxt.options.dev ? randomBytes(24).toString('hex') : ''
    knit.devToken = devToken
    // The Knit DevTools page's cookie carries its own token: a client that reads the cookie does not
    // get the bridge token (server/lib/dev/overview.ts `devRequestAllowed`).
    knit.devToolsToken = nuxt.options.dev ? randomBytes(24).toString('hex') : ''
    let bridgeFile: string | undefined
    if (nuxt.options.dev) {
      addServerHandler({ route: DEV_BRIDGE_ROUTE, handler: resolveCore('../server/handlers/dev-migrations.ts') })
      for (const route of Object.values(DEV_BRIDGE_RECENT_ROUTES)) addServerHandler({ route, handler: resolveCore('../server/handlers/dev-recent.ts') })
      nuxt.hook('close', () => {
        if (bridgeFile) rmSync(bridgeFile, { force: true })
      })
    }

    // Friendly pointer once the dev server is listening.
    nuxt.hook('listen', (_server, listener: { url?: string }) => {
      if (!listener.url) return
      logger.box(`Knit admin → ${new URL('/admin', listener.url).href}`)
      if (!devToken) return
      // `memory://` and other URLs have no folder to write next to (checked before `resolve`, which
      // would turn `memory://` into a relative path).
      const configured = process.env['NUXT_KNIT_DATA_DIR'] || DEFAULT_DATA_DIR
      if (configured.includes('://')) return
      const dataDir = resolve(nuxt.options.rootDir, configured)
      bridgeFile = devBridgeFile(dataDir)
      const info: DevBridgeInfo = { url: listener.url, token: devToken, pid: process.pid }
      mkdirSync(dirname(bridgeFile), { recursive: true })
      writeFileSync(bridgeFile, JSON.stringify(info), { mode: 0o600 })
    })

    // 5. Re-scan when a layer schema file is added or removed during dev.
    nuxt.hook('builder:watch', async (event, path) => {
      // Only a layer's own files: `<layer>/server/database/schema.ts` and `<layer>/admin.ts`
      // (not `server/utils/admin.ts` or `foo-admin.ts`).
      const file = resolve(nuxt.options.rootDir, path)
      const layerRoots = nuxt.options._layers.map(l => resolve(l.config.rootDir ?? l.cwd))
      const isSchema = file.endsWith(`/${SCHEMA_RELATIVE_PATH}`)
      const isAdmin = layerRoots.some(root => file === resolve(root, ADMIN_FILENAME))
      if (!isSchema && !isAdmin) return
      if (event !== 'add' && event !== 'unlink') return
      refresh()
      logger.info(`Layer schemas/admin changed (${event}: ${path}); regenerating.`)
      await updateTemplates({
        filter: t => [BARREL_FILENAME, TYPES_FILENAME, ADMIN_BARREL_FILENAME, APPS_FILENAME].includes(t.filename),
      })
    })
  },
})
