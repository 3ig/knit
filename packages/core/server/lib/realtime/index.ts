/**
 * `@knit-framework/core/realtime`: channels, the broker and model broadcasting.
 * Framework-agnostic: Nitro, tasks and `manage` commands import it. The SSE/WebSocket endpoints live in Nitro (`server/api/_realtime/`).
 */
export {
  authorizeChannel,
  checkChannelRule,
  clearChannels,
  createChannelContext,
  defineChannel,
  filterForSubscriber,
  getChannels,
  isChannel,
  registerChannel,
  registerChannelModules,
  resolveChannel,
  type ChannelContext,
  type ChannelDefinition,
  type ChannelEvent,
  type ChannelFilterResult,
  type ChannelOptions,
  type ChannelRule,
  type ChannelVerdict,
  type RealtimeMessage,
  type RealtimeModelMarker,
  type ResolvedChannel,
} from './channels'
export {
  DEFAULT_MAX_QUEUE,
  DEFAULT_REVALIDATE_MS,
  RealtimeConnection,
  type RealtimeConnectionOptions,
  type RevokedChannel,
} from './connection'
export { compileChannelPattern, ChannelPatternError, type ChannelPattern } from './patterns'
export {
  closeRealtime,
  configureRealtime,
  DEFAULT_REALTIME_SETTINGS,
  getBroker,
  MemoryBackend,
  nextMessageId,
  parseRealtimeBackend,
  publish,
  realtimeSettingsFromEnv,
  RealtimeBroker,
  RealtimeError,
  resolveRealtimeSettings,
  type RealtimeBackend,
  type RealtimeBackendName,
  type RealtimeListener,
  type RealtimeSettings,
} from './broker'
export { broadcastModel, type BroadcastModelOptions } from './model'
export { isTrustedOrigin } from './origin'
export type { KnitChannelInput, KnitChannelName, KnitChannelParams, KnitChannelPattern, KnitChannels } from '../../../shared/knit-types'
export {
  MODEL_EVENTS,
  REALTIME_BASE,
  REALTIME_SSE_PATH,
  REALTIME_WS_PATH,
  type ModelEvent,
  type RealtimeEnvelope,
  type RealtimeTransport,
} from '../../../shared/realtime'
