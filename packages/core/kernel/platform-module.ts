/**
 * Platform services module: discovers each layer's `server/tasks/*.ts`, `server/sitemaps/*.ts` and
 * `server/channels/*.ts` (realtime), generates their barrels, wires the task scheduler into Nitro's `scheduledTasks`, and fills in
 * path defaults for file storage and the fs cache.
 */
import { addTemplate, addTypeTemplate, createResolver, defineNuxtModule, updateTemplates, useLogger } from '@nuxt/kit'
import { relative, resolve } from 'pathe'
import { discoverLayerModules, PLATFORM_DIRS, renderModulesBarrel, type DiscoveredModule } from './platform'

const TASKS_BARREL = 'knit/tasks.ts'
const SITEMAPS_BARREL = 'knit/sitemaps.ts'
const CHANNELS_BARREL = 'knit/channels.ts'
const TYPES_FILENAME = 'types/knit-platform.d.ts'
const MODULE_TYPES_FILENAME = 'types/knit-platform-modules.d.ts'
/** Nitro task that enqueues due `defineTask({ schedule })` tasks; Nitro runs it every minute. */
export const SCHEDULER_TASK = 'knit:scheduler'

export default defineNuxtModule({
  meta: { name: '@knit-framework/core/platform' },
  setup(_options, nuxt) {
    const logger = useLogger('knit:platform')
    const { resolve: resolveCore } = createResolver(import.meta.url)
    let tasks: DiscoveredModule[] = []
    let sitemaps: DiscoveredModule[] = []
    let channels: DiscoveredModule[] = []
    const refresh = (): void => {
      tasks = discoverLayerModules(nuxt.options._layers, 'tasks')
      sitemaps = discoverLayerModules(nuxt.options._layers, 'sitemaps')
      channels = discoverLayerModules(nuxt.options._layers, 'channels')
    }
    refresh()
    if (tasks.length || sitemaps.length || channels.length) {
      logger.info(`Discovered ${tasks.length} task module(s), ${sitemaps.length} sitemap module(s), ${channels.length} channel module(s)`)
    }

    const tasksBarrel = addTemplate({
      filename: TASKS_BARREL,
      write: true,
      getContents: () => renderModulesBarrel(tasks, 'taskModules'),
    })
    const sitemapsBarrel = addTemplate({
      filename: SITEMAPS_BARREL,
      write: true,
      getContents: () => renderModulesBarrel(sitemaps, 'sitemapModules'),
    })
    // Realtime channels; used at runtime by `server/utils/realtime.ts` so production keeps them.
    const channelsBarrel = addTemplate({
      filename: CHANNELS_BARREL,
      write: true,
      getContents: () => renderModulesBarrel(channels, 'channelModules'),
    })
    nuxt.options.alias['#knit/tasks'] = tasksBarrel.dst
    nuxt.options.alias['#knit/sitemaps'] = sitemapsBarrel.dst
    nuxt.options.alias['#knit/channels'] = channelsBarrel.dst

    // Rollup warns when an annotation comment sits where it can't apply, then drops the comment
    // (the output is unaffected). Two dependencies trigger it on every build: Vue's
    // `defineSSRCustomElement` (Vite's server build wraps the annotated arrow in parentheses) and a
    // zod comment that mentions `@__PURE__` in prose. Hide only that warning; keep all others.
    nuxt.hook('nitro:init', (nitro) => {
      nitro.hooks.hook('rollup:before', (_nitro, rollupConfig) => {
        const previous = rollupConfig.onwarn
        rollupConfig.onwarn = (warning, warn) => {
          if (warning.code === 'INVALID_ANNOTATION') return
          if (previous) previous(warning, warn)
          else warn(warning)
        }
      })
    })

    nuxt.hook('nitro:config', (nitroConfig) => {
      // Serverless and edge hosts: no long-running process and no writable disk (docs/deployment).
      const preset = String(nitroConfig.preset ?? process.env['NITRO_PRESET'] ?? '').toLowerCase()
      if (!nuxt.options.dev && /vercel|netlify|cloudflare|aws-lambda|azure|deno-deploy|firebase/.test(preset)) {
        logger.warn(
          `Building for "${preset}": serverless hosts have no writable disk and stop the process between requests. `
          + 'Set DATABASE_URL (Postgres), NUXT_KNIT_STORAGE_DRIVER=s3, NUXT_KNIT_TASKS_SERVER_WORKER=never with a worker elsewhere, '
          + 'and expect SSE only (no WebSockets). See https://3ig.github.io/knit/docs/deployment',
        )
      }
      nitroConfig.alias ||= {}
      nitroConfig.alias['#knit/tasks'] = tasksBarrel.dst
      nitroConfig.alias['#knit/sitemaps'] = sitemapsBarrel.dst
      nitroConfig.alias['#knit/channels'] = channelsBarrel.dst
      // Nitro's scheduler (`scheduledTasks`) runs our scheduler task every minute while the
      // server is up; `manage worker` runs the same schedule when the server is not.
      nitroConfig.experimental ||= {}
      nitroConfig.experimental.tasks = true
      nitroConfig.tasks ||= {}
      nitroConfig.tasks[SCHEDULER_TASK] = {
        handler: resolveCore('../server/lib/tasks/scheduler-task.ts'),
        description: 'Enqueues due scheduled Knit tasks (defineTask({ schedule })).',
      }
      nitroConfig.scheduledTasks ||= {}
      const everyMinute = nitroConfig.scheduledTasks['* * * * *']
      const list = everyMinute === undefined ? [] : Array.isArray(everyMinute) ? everyMinute : [everyMinute]
      if (!list.includes(SCHEDULER_TASK)) list.push(SCHEDULER_TASK)
      nitroConfig.scheduledTasks['* * * * *'] = list
    })

    // `ctx.db` in task files is typed with the merged project schema.
    addTypeTemplate(
      {
        filename: TYPES_FILENAME,
        getContents: ({ nuxt }) => {
          const typesModule = './' + relative(resolve(nuxt.options.buildDir, 'types'), resolveCore('../server/lib/tasks/types.ts')).replace(/\.ts$/, '')
          return [
            '// Generated by @knit-framework/core — do not edit.',
            `declare module '${typesModule}' {`,
            '  interface KnitTaskTypes {',
            '    db: Knit.Database',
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

    // `Knit.Tasks` / `Knit.Channels` are derived from the barrels' types (shared/knit-types.ts).
    // App and server contexts only: the barrels import server files, which may use Nitro
    // auto-imports that the shared and node contexts do not have. There the types fall back.
    addTypeTemplate(
      {
        filename: MODULE_TYPES_FILENAME,
        getContents: ({ nuxt }) => {
          const fromTypes = (p: string): string =>
            './' + relative(resolve(nuxt.options.buildDir, 'types'), p).replace(/\.ts$/, '')
          return [
            '// Generated by @knit-framework/core — do not edit.',
            `declare module '${fromTypes(resolveCore('../shared/knit-types.ts'))}' {`,
            '  interface KnitProjectTypes {',
            `    taskModules: typeof import('${fromTypes(tasksBarrel.dst)}')['taskModules']`,
            `    channelModules: typeof import('${fromTypes(channelsBarrel.dst)}')['channelModules']`,
            '  }',
            '}',
            '',
            'export {}',
            '',
          ].join('\n')
        },
      },
      { nuxt: true, nitro: true },
    )

    // Relative defaults, resolved against the app folder at runtime (server/utils/paths.ts).
    const knit = nuxt.options.runtimeConfig.knit
    if (knit) {
      knit.storage.dir ||= '.data/uploads'
      knit.cache.base ||= '.data/cache'
    }

    nuxt.hook('builder:watch', async (event, path) => {
      if (event !== 'add' && event !== 'unlink') return
      const dirs = Object.values(PLATFORM_DIRS).map(d => `/server/${d}/`)
      if (!dirs.some(d => path.replace(/\\/g, '/').includes(d))) return
      refresh()
      logger.info(`Platform modules changed (${event}: ${path}); regenerating.`)
      await updateTemplates({ filter: t => [TASKS_BARREL, SITEMAPS_BARREL, CHANNELS_BARREL].includes(t.filename) })
    })
  },
})
