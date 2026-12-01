/**
 * Knit's logger (Django: the `logging` setup), built on LogLayer (https://loglayer.dev).
 * - **pretty** (dev default): colourful, readable lines via the Simple Pretty Terminal transport.
 * - **json** (production default): one JSON object per line on stdout, ready for any log shipper.
 * Secrets (passwords, tokens, cookies, authorization headers) are always redacted.
 *
 * Shared by Nitro and the `manage` CLI: framework code calls `getLogger('scope')`; Nitro code
 * uses the auto-imported `useLogger()` / `useRequestLogger(event)` on top of it.
 */
import { redactionPlugin } from '@loglayer/plugin-redaction'
import { LogLayer, LogLevel, StructuredTransport, type ILogLayer, type LogLayerTransport } from 'loglayer'
import { serializeError } from 'serialize-error'

export type { ILogLayer as Logger } from 'loglayer'

export const LOG_LEVELS = ['trace', 'debug', 'info', 'warn', 'error', 'fatal'] as const
export type LogLevelName = (typeof LOG_LEVELS)[number]
export type LogFormat = 'pretty' | 'json'

export interface LoggerSettings {
  level: LogLevelName
  format: LogFormat
  /** Extra redaction paths (fast-redact syntax), on top of `DEFAULT_REDACT_PATHS`. */
  redact?: readonly string[]
}

/** Keys redacted wherever they appear (top level and one level deep). */
export const DEFAULT_REDACT_PATHS: readonly string[] = [
  'password', 'newPassword', 'currentPassword', 'token', 'accessToken', 'refreshToken', 'secret',
  'authorization', 'cookie', 'apiKey',
  '*.password', '*.newPassword', '*.currentPassword', '*.token', '*.accessToken', '*.refreshToken',
  '*.secret', '*.authorization', '*.cookie', '*.apiKey',
]

const PRETTY = Symbol.for('knit.logger.pretty')
type PrettyStore = { [PRETTY]?: () => LogLayerTransport }

/**
 * Registers the transport used for the `pretty` format (`prettyTransport` from `./pretty`). Until
 * one is registered, `pretty` falls back to JSON lines.
 */
export function usePrettyTransport(factory: () => LogLayerTransport): void {
  ;(globalThis as PrettyStore)[PRETTY] = factory
}

export function createLogger(settings: LoggerSettings): ILogLayer {
  const pretty = settings.format === 'pretty' ? (globalThis as PrettyStore)[PRETTY] : undefined
  const log = new LogLayer({
    transport: pretty
      ? pretty()
      : new StructuredTransport({ logger: console, messageField: 'msg', dateField: 'time', levelField: 'level', stringify: true }),
    errorSerializer: serializeError,
    plugins: [redactionPlugin({ paths: [...DEFAULT_REDACT_PATHS, ...(settings.redact ?? [])] })],
  })
  log.setLevel(LogLevel[settings.level])
  return log
}

function parseLevel(value: string | undefined, fallback: LogLevelName): LogLevelName {
  const v = value?.trim().toLowerCase()
  return (LOG_LEVELS as readonly string[]).includes(v ?? '') ? v as LogLevelName : fallback
}

/** Settings from `runtimeConfig.knit.log` (or env), with dev/prod defaults. */
export function loggerSettingsFrom(
  config: { level?: string | undefined, format?: string | undefined, redact?: string | undefined } | undefined,
  dev: boolean,
): LoggerSettings {
  const format = config?.format === 'json' || config?.format === 'pretty' ? config.format : dev ? 'pretty' : 'json'
  return {
    level: parseLevel(config?.level, dev ? 'debug' : 'info'),
    format,
    redact: (config?.redact ?? '').split(',').map(s => s.trim()).filter(Boolean),
  }
}

const KEY = Symbol.for('knit.logger')
type Store = { root?: ILogLayer, scoped: Map<string, ILogLayer> }
function store(): Store {
  const g = globalThis as typeof globalThis & { [KEY]?: Store }
  return (g[KEY] ??= { scoped: new Map() })
}

/** Installs the process-wide logger (Nitro's plugin and the CLI call this once). */
export function configureLogger(settings: LoggerSettings): ILogLayer {
  const s = store()
  s.root = createLogger(settings)
  s.scoped.clear()
  return s.root
}

/**
 * The process-wide logger, optionally scoped: `getLogger('tasks').info('…')` prints `[knit:tasks] …`.
 * Falls back to env-based settings (`NUXT_KNIT_LOG_*`) if nothing configured it yet.
 */
export function getLogger(scope?: string): ILogLayer {
  const s = store()
  s.root ??= createLogger(loggerSettingsFrom({
    level: process.env['NUXT_KNIT_LOG_LEVEL'],
    format: process.env['NUXT_KNIT_LOG_FORMAT'],
    redact: process.env['NUXT_KNIT_LOG_REDACT'],
  }, process.env['NODE_ENV'] !== 'production'))
  if (!scope) return s.root
  let scoped = s.scoped.get(scope)
  if (!scoped) {
    scoped = s.root.withPrefix(`[knit:${scope}]`)
    s.scoped.set(scope, scoped)
  }
  return scoped
}

/** Joins console-style arguments into one message (for APIs that take `(...args) => void`). */
export function formatLogArgs(args: readonly unknown[]): string {
  return args.map(a => (typeof a === 'string' ? a : a instanceof Error ? a.message : JSON.stringify(a))).join(' ')
}
