/**
 * Model broadcasting: publish `created` / `updated` / `deleted` whenever a table is written
 * through `useModel()` (the admin, resources, tasks and commands all do).
 *
 *   broadcastModel(comment, {
 *     channel: row => `comments:post:${row.postId}`,
 *     serialize: row => ({ id: row.id, body: row.body, approved: row.approved }),
 *   })
 *
 * Call it next to the table (the bottom of the layer's `server/database/schema.ts`), so the server
 * and `manage` processes both broadcast. Events are published after the write's transaction
 * commits, never for a rolled-back write. Raw `useDB()` writes do not fire signals, so they do not
 * broadcast either.
 */
import type { PgTable } from 'drizzle-orm/pg-core'
import type { KnitChannelInput } from '../../../shared/knit-types'
import { MODEL_EVENTS, type ModelEvent } from '../../../shared/realtime'
import { getLogger } from '../logger'
import { onCommit, signals, type ModelDatabase, type Row } from '../models'
import { publish } from './broker'

type MaybePromise<T> = T | Promise<T>

/** What `broadcastModel()` takes. `T` is the table and `C` the channel names it publishes to. */
export interface BroadcastModelOptions<T extends PgTable, C extends string = string> {
  /**
   * The channel(s) a row's events go to. Return `null` or `[]` to skip the row. Inside a project,
   * a literal or template name has to match a declared channel (`Knit.Channels`).
   */
  channel: (row: Row<T>, event: ModelEvent) => KnitChannelInput<C> | readonly KnitChannelInput<C>[] | null | undefined
  /**
   * Which events to publish.
   * @default ['created', 'updated', 'deleted']
   */
  events?: readonly ModelEvent[]
  /**
   * The event payload. Default: the whole row. Runs inside the write's transaction: query with
   * the `db` it receives. Keep it small (ids and display fields); payloads are capped at
   * `maxPayload` (64 KiB by default).
   */
  serialize?: (row: Row<T>, info: { event: ModelEvent, db: ModelDatabase }) => MaybePromise<unknown>
}

function channelsOf(value: string | readonly string[] | null | undefined): string[] {
  if (!value) return []
  return typeof value === 'string' ? [value] : [...new Set(value)]
}

/**
 * Connects signal receivers that broadcast the table's writes. Returns a disconnect function.
 * Call it next to the table, at the bottom of the layer's `server/database/schema.ts`.
 *
 * @signature function broadcastModel(table: PgTable, options: BroadcastModelOptions): () => void
 * @example
 * broadcastModel(comment, {
 *   channel: row => `comments:post:${row.postId}`,
 *   events: ['created', 'deleted'],
 *   serialize: row => ({ id: row.id, authorId: row.authorId, approved: row.approved }),
 * })
 */
export function broadcastModel<T extends PgTable, const C extends string>(table: T, options: BroadcastModelOptions<T, C>): () => void {
  const events = new Set<ModelEvent>(options.events ?? MODEL_EVENTS)

  const broadcast = async (row: Row<T>, event: ModelEvent, db: ModelDatabase): Promise<void> => {
    if (!events.has(event)) return
    const channels = channelsOf(options.channel(row, event))
    if (!channels.length) return
    const data = options.serialize ? await options.serialize(row, { event, db }) : row
    await onCommit(db, async () => {
      for (const channel of channels) {
        try {
          await publish(channel, event, data)
        }
        catch (error) {
          getLogger('realtime').withError(error).error(`Could not broadcast ${event} on "${channel}"`)
        }
      }
    })
  }

  const disconnectSave = signals.postSave.connect(table, ({ instance, created, db }) =>
    broadcast(instance, created ? 'created' : 'updated', db))
  const disconnectDelete = signals.postDelete.connect(table, ({ instance, db }) =>
    broadcast(instance, 'deleted', db))
  return () => {
    disconnectSave()
    disconnectDelete()
  }
}
