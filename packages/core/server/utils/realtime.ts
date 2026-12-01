/**
 * Nitro helpers for realtime: settings from `runtimeConfig.knit.realtime`, the channel registry
 * (filled from the `#framework/channels` barrel) and session lookup for the transports.
 * `publish`, `broadcastModel` and `defineChannel` are auto-imported from here.
 */
import { channelModules } from '#framework/channels'
import type { AuthSession } from '../lib/auth'
import {
  getChannels,
  registerChannelModules,
  resolveRealtimeSettings,
  type ChannelDefinition,
  type RealtimeSettings,
} from '../lib/realtime'

export { broadcastModel, defineChannel, publish } from '../lib/realtime'

let loaded = false

/** Every declared channel (each layer's `server/channels/*.ts`). */
export function useRealtimeChannels(): ChannelDefinition[] {
  if (!loaded) {
    // `channelModules` is used at runtime so production bundling keeps every channel file.
    registerChannelModules(channelModules as Record<string, Record<string, unknown>>)
    loaded = true
  }
  return getChannels()
}

/** `runtimeConfig.knit.realtime`, normalised (env overrides arrive as strings). */
export function useRealtimeSettings(): RealtimeSettings {
  const config = useRuntimeConfig().knit.realtime
  const url = resolveRealtimeDatabaseUrl()
  return resolveRealtimeSettings({ ...config, ...(url !== undefined ? { url } : {}) })
}

function resolveRealtimeDatabaseUrl(): string | undefined {
  const url = process.env['DATABASE_URL']
  return url && /^postgres(?:ql)?:\/\//i.test(url) ? url : undefined
}

/**
 * The session for a set of request headers (the WebSocket upgrade has no h3 event).
 * Banned users get `null`.
 */
export async function getRealtimeSession(headers: Headers): Promise<AuthSession | null> {
  if (!headers.get('cookie')) return null
  const session = await useServerAuth().api.getSession({ headers })
  return session && !session.user.banned ? session : null
}
