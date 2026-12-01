/**
 * The pretty (dev) transport, kept out of `logger/index.ts` on purpose: the package's CommonJS
 * build can't load chalk 5, and schema files (which drizzle-kit loads with `require()`) import
 * the logger indirectly. The server plugin and the `manage` CLI register it at startup.
 */
import { getSimplePrettyTerminal, moonlight } from '@loglayer/transport-simple-pretty-terminal'
import type { LogLayerTransport } from 'loglayer'

export function prettyTransport(): LogLayerTransport {
  return getSimplePrettyTerminal({ runtime: 'node', viewMode: 'inline', theme: moonlight, timestampFormat: 'HH:mm:ss' })
}
