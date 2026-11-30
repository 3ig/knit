/**
 * Public resources module: discovers each layer's `server/resources/*.ts`, generates the
 * `#framework/resources` barrel and mounts one Nitro handler under the prefix (default `/api/r`)
 * that serves list/create/retrieve/update/delete, `_schema`, `_choices`, `openapi.json` and `docs`.
 *
 * Configure in nuxt.config: `knitResources: { prefix: '/api/v1', docs: false }`.
 */
import { addServerHandler, addTemplate, createResolver, defineNuxtModule, updateTemplates, useLogger } from '@nuxt/kit'
import { DEFAULT_RESOURCE_PREFIX } from '../shared/resources'
import type { DiscoveredModule } from './platform'
import { discoverLayerResources, normalizeResourcePrefix, renderResourcesBarrel, RESOURCES_DIR } from './resources'

export interface KnitResourcesOptions {
  /** URL prefix, below `/api/`. Default `/api/r`. Routes are mounted at build time. */
  prefix: string
  /** Serve the HTML reference at `<prefix>/docs`. `openapi.json` is always served. */
  docs: boolean
  /** `info.title` of the OpenAPI document. */
  title: string
}

const BARREL = 'framework/resources.ts'

export default defineNuxtModule<KnitResourcesOptions>({
  meta: { name: '@framework/core/resources', configKey: 'knitResources' },
  defaults: {
    prefix: DEFAULT_RESOURCE_PREFIX,
    docs: true,
    title: 'Knit resources',
  },
  setup(options, nuxt) {
    const logger = useLogger('framework:resources')
    const { resolve: resolveCore } = createResolver(import.meta.url)
    const prefix = normalizeResourcePrefix(options.prefix)

    let modules: DiscoveredModule[] = []
    const refresh = (): void => {
      modules = discoverLayerResources(nuxt.options._layers)
    }
    refresh()
    if (modules.length) logger.info(`Discovered ${modules.length} resource module(s) under ${prefix}`)

    // Plain JavaScript (see AGENTS.md): the handler uses `resourceModules` at runtime, so
    // production bundling keeps every resource file.
    const barrel = addTemplate({ filename: BARREL, write: true, getContents: () => renderResourcesBarrel(modules) })
    const typesPath = resolveCore('../shared/resources.ts')
    nuxt.options.alias['#framework/resources'] = barrel.dst
    nuxt.options.alias['#framework/resources-types'] = typesPath
    nuxt.hook('nitro:config', (nitroConfig) => {
      nitroConfig.alias ||= {}
      nitroConfig.alias['#framework/resources'] = barrel.dst
      nitroConfig.alias['#framework/resources-types'] = typesPath
    })

    // The client (`useResource`, `<KnitModelForm>`) reads the prefix from public runtime config.
    const runtime = nuxt.options.runtimeConfig
    runtime.public.knitResources = { prefix }
    runtime.knitResources = { docs: options.docs, title: options.title }

    const handler = resolveCore('../server/handlers/resources.ts')
    addServerHandler({ route: prefix, handler })
    addServerHandler({ route: `${prefix}/**`, handler })

    nuxt.hook('builder:watch', async (event, path) => {
      if (event !== 'add' && event !== 'unlink') return
      if (!path.replace(/\\/g, '/').includes(`/server/${RESOURCES_DIR}/`)) return
      refresh()
      logger.info(`Resources changed (${event}: ${path}); regenerating.`)
      await updateTemplates({ filter: t => t.filename === BARREL })
    })
  },
})
