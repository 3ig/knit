/**
 * Nitro helpers for realtime: settings from `runtimeConfig.knit.realtime`, the channel registry
 * (filled from the `#knit/channels` barrel) and session lookup for the transports.
 * `publish`, `broadcastModel` and `defineChannel` are auto-imported from here.
 */
import { channelModules } from '#knit/channels'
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

/** @internal Every declared channel (each layer's `server/channels/*.ts`). */
export function useRealtimeChannels(): ChannelDefinition[] {
  if (!loaded) {
    // `channelModules` is used at runtime so production bundling keeps every channel file.
    registerChannelModules(channelModules as Record<string, Record<string, unknown>>)
    loaded = true
  }
  return getChannels()
}

/** `runtimeConfig.knit.realtime` and `DATABASE_URL`, validated (shared/config-schema.ts). */
export function useRealtimeSettings(): RealtimeSettings {
  const config = useKnitConfig()
  return resolveRealtimeSettings({ ...config.knit.realtime, url: config.databaseUrl || undefined, listenUrl: config.databaseDirectUrl || undefined })
}

/**
 * The session for a set of request headers (the WebSocket upgrade has no h3 event).
 * Banned users get `null`.
 */
export async function getRealtimeSession(headers: Headers): Promise<AuthSession | null> {
  if (!headers.get('cookie')) return null
  // Asked of the database each time: this is how a ban or a sign-out closes a live connection.
  const session = await useServerAuth().api.getSession({ headers, query: { disableCookieCache: true } })
  return session && !session.user.banned ? session : null
}
