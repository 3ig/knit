/**
 * The Knit tab in Nuxt DevTools, under `nuxt dev` only: the page at `/__knit/devtools` (models,
 * routes, tasks, mail, realtime, errors, migrations), its JSON routes under `/api/_knit/dev/*`, the
 * cookie that lets the page call them, and the DevTools dock entry that frames it.
 *
 * Production builds get none of it: no page, no handler, and `@nuxt/devtools-kit` is never loaded.
 * Only the `#knit/dev-routes` alias exists there (an empty manifest), so the handler type-checks.
 */
import { readFileSync } from 'node:fs'
import { addServerHandler, addTemplate, createResolver, defineNuxtModule, extendPages, updateTemplates } from '@nuxt/kit'
import { DEV_PEER_HEADER, DEVTOOLS_PAGE_PATH, DEVTOOLS_ROUTES, type DevRoutesManifest } from '../shared/devtools'
import { buildDevRoutesManifest, devtoolsOn, renderDevRoutesModule, type HandlerLike, type PageLike } from './devtools'

const ROUTES_FILENAME = 'knit/dev-routes.ts'
const ROUTES_ALIAS = '#knit/dev-routes'
const DEVTOOLS_FILENAME = 'knit/devtools-enabled.ts'
const DEVTOOLS_ALIAS = '#knit/devtools-enabled'

export default defineNuxtModule({
  meta: { name: '@knit-framework/core/devtools' },
  async setup(_options, nuxt) {
    const { resolve: resolveCore } = createResolver(import.meta.url)
    const dev = nuxt.options.dev

    // Nitro's handler list (route files are scanned from the layers by the manifest itself).
    let nitroHandlers = (): readonly HandlerLike[] => []
    const routes = addTemplate({
      filename: ROUTES_FILENAME,
      write: true,
      getContents: ({ app }) => {
        const empty: DevRoutesManifest = { pages: [], handlers: [] }
        if (!dev) return renderDevRoutesModule(empty)
        return renderDevRoutesModule(buildDevRoutesManifest({
          pages: (app.pages ?? []) as PageLike[],
          handlers: nitroHandlers(),
          layers: nuxt.options._layers,
          rootDir: nuxt.options.rootDir,
        }))
      },
    })
    // Whether the dev server's Content-Security-Policy allows what Nuxt DevTools loads. Always
    // false in a build, so the production policy never changes.
    const devtoolsFlag = addTemplate({
      filename: DEVTOOLS_FILENAME,
      write: true,
      getContents: () => `export const devtoolsEnabled = ${dev && devtoolsOn(nuxt.options.devtools)}\n`,
    })
    nuxt.options.alias[ROUTES_ALIAS] = routes.dst
    nuxt.options.alias[DEVTOOLS_ALIAS] = devtoolsFlag.dst
    nuxt.hook('nitro:config', (nitroConfig) => {
      nitroConfig.alias ||= {}
      nitroConfig.alias[ROUTES_ALIAS] = routes.dst
      nitroConfig.alias[DEVTOOLS_ALIAS] = devtoolsFlag.dst
    })

    if (!dev) return

    // The page lives outside `app/pages`, so only this call mounts it.
    extendPages((pages) => {
      pages.push({ name: 'knit-devtools', path: DEVTOOLS_PAGE_PATH, file: resolveCore('../app/devtools/page.vue') })
    })
    // Sets the httpOnly cookie the page's requests carry (server/handlers/dev-tools-cookie.ts). Not
    // mounted on the page's route: Nitro strips a middleware's route from `event.path`.
    addServerHandler({ middleware: true, handler: resolveCore('../server/handlers/dev-tools-cookie.ts') })
    for (const route of Object.values(DEVTOOLS_ROUTES)) addServerHandler({ route, handler: resolveCore('../server/handlers/dev-tools.ts') })

    // The worker that renders the page sits behind the dev server's proxy and sees no socket
    // address, and the proxy keeps a client-sent `X-Forwarded-For`. So the listening server stamps
    // every request with the address it really came from, replacing whatever the client sent; the
    // cookie middleware trusts only this header.
    nuxt.hook('listen', (server) => {
      server.prependListener('request', (req) => {
        req.headers[DEV_PEER_HEADER] = req.socket.remoteAddress ?? ''
      })
    })

    // Module handlers are known once Nitro exists; regenerate the manifest with them.
    nuxt.hook('nitro:init', async (instance) => {
      nitroHandlers = () => instance.options.handlers
      await updateTemplates({ filter: t => t.filename === ROUTES_FILENAME })
    })
    // A page or route file added or removed while `nuxt dev` runs.
    nuxt.hook('builder:watch', async (event, path) => {
      if (event !== 'add' && event !== 'unlink') return
      if (!/(^|\/)(app\/pages|server\/api|server\/routes)\//.test(path.replace(/\\/g, '/'))) return
      await updateTemplates({ filter: t => t.filename === ROUTES_FILENAME })
    })

    // The dock entry. Imported only here, so production builds never load the kit; the hook only
    // fires when Nuxt DevTools is installed and running. The icon is Knit's spool mark (an Iconify
    // name would need its collection in the DevTools client).
    const { onDevtoolsReady, NUXT_DEVTOOLS_GROUP_ID } = await import('@nuxt/devtools-kit')
    const icon = `data:image/svg+xml,${encodeURIComponent(readFileSync(resolveCore('../public/favicon.svg'), 'utf8'))}`
    onDevtoolsReady((ctx) => {
      ctx.docks.register({
        id: 'knit',
        title: 'Knit',
        icon,
        type: 'iframe',
        url: DEVTOOLS_PAGE_PATH,
        groupId: NUXT_DEVTOOLS_GROUP_ID,
        category: 'modules',
      })
    }, nuxt)
  },
})
