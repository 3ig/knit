import { closeRealtime, configureRealtime } from '../lib/realtime'
import { getLogger } from '../lib/logger'

/**
 * Realtime runtime: configures the process broker from `runtimeConfig.knit.realtime`
 * (NUXT_KNIT_REALTIME_*), registers every layer's channels and closes the broker on shutdown
 * (ending open SSE streams' listeners and the Postgres LISTEN connection).
 */
export default defineNitroPlugin((nitroApp) => {
  const settings = useRealtimeSettings()
  const ready = configureRealtime(settings)
    .then((broker) => {
      const channels = useRealtimeChannels()
      if (import.meta.dev && channels.length) {
        getLogger('realtime').info(`${channels.length} channel(s) (${broker.backend.name} backend): ${channels.map(c => c.name).join(', ')}`)
      }
    })
    .catch((error: unknown) => {
      getLogger('realtime').withError(error).error('Realtime setup failed')
    })
  nitroApp.hooks.hook('close', async () => {
    await ready
    await closeRealtime()
  })
})
