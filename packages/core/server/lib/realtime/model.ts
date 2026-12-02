/**
 * Model broadcasting: publish `created` / `updated` / `deleted` whenever a table is written
 * through `useModel()` (the admin, resources, tasks and commands all do). For a soft-delete model,
 * moving a row to the trash publishes `deleted` and restoring it publishes `created`.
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
import { getTableName } from 'drizzle-orm'
import type { PgTable } from 'drizzle-orm/pg-core'
import type { KnitChannelInput } from '../../../shared/knit-types'
import { MODEL_EVENTS, type ModelEvent } from '../../../shared/realtime'
import { getLogger } from '../logger'
import { getModelMeta, onCommit, policyApplies, policyContext, primaryKeyOf, signals, useModel, type ActorOrganization, type ModelActor, type ModelDatabase, type Row, type WhereInput } from '../models'
import type { AuthAccess } from '../../../shared/auth'
import { localMessageContext, publishWithContext } from './broker'
import type { RealtimeMessage, RealtimeModelMarker } from './channels'

// Tables that broadcast, by name, so a process that receives a model message it did not publish
// (a replay, another instance) can find the table and its policy. Every process that loads the
// layer's schema file registers the same tables.
const TABLES_KEY = Symbol.for('knit.realtime.tables')
function broadcastTables(): Map<string, PgTable> {
  const g = globalThis as typeof globalThis & { [TABLES_KEY]?: Map<string, PgTable> }
  return (g[TABLES_KEY] ??= new Map())
}

/**
 * The table a model message names, if `broadcastModel()` was called for it in this process.
 * @internal
 */
export function broadcastTable(name: string): PgTable | undefined {
  return broadcastTables().get(name)
}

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

  // The row as it was before an update, kept per transaction until the update's postSave: delivery
  // tells a subscriber who could see the old row, and not the new one, that it is gone.
  const before = new WeakMap<object, Map<unknown, Row<T>>>()
  const { key } = primaryKeyOf(table)
  const tableName = getTableName(table)
  broadcastTables().set(tableName, table)

  const broadcast = async (row: Row<T>, event: ModelEvent, db: ModelDatabase, previous?: Row<T>): Promise<void> => {
    if (!events.has(event)) return
    const channels = channelsOf(options.channel(row, event))
    if (!channels.length) return
    const data = options.serialize ? await options.serialize(row, { event, db }) : row
    const id = (row as Record<string, unknown>)[key]
    const policy = Boolean(getModelMeta(table).policy)
    // The marker tells every process that delivers the message which row it is about.
    const marker: RealtimeModelMarker = { table: tableName, key, id: typeof id === 'number' ? id : String(id), policy }
    // The row stays in this process, so delivery can apply the policy without a query; only kept
    // when there is a policy to apply.
    const local: BroadcastContext | undefined = policy ? { table, row, event, ...(previous ? { previous } : {}) } : undefined
    await onCommit(db, async () => {
      for (const channel of channels) {
        try {
          await publishWithContext(channel, event, data, local, marker)
        }
        catch (error) {
          getLogger('realtime').withError(error).error(`Could not broadcast ${event} on "${channel}"`)
        }
      }
    })
  }

  const disconnectPreSave = signals.preSave.connect(table, ({ existing, created, db }) => {
    if (created || !existing || !events.has('updated')) return
    const rows = before.get(db) ?? new Map<unknown, Row<T>>()
    rows.set((existing as Record<string, unknown>)[key], existing as Row<T>)
    before.set(db, rows)
  })
  const disconnectSave = signals.postSave.connect(table, ({ instance, created, restored, db }) => {
    const rows = before.get(db)
    const id = (instance as Record<string, unknown>)[key]
    const previous = created ? undefined : rows?.get(id)
    rows?.delete(id)
    // A row taken out of the trash appears again: subscribers see it as new.
    return broadcast(instance, created || restored ? 'created' : 'updated', db, previous)
  })
  const disconnectDelete = signals.postDelete.connect(table, ({ instance, db }) =>
    broadcast(instance, 'deleted', db))
  return () => {
    disconnectPreSave()
    disconnectSave()
    disconnectDelete()
  }
}

/** The row behind a model broadcast, kept in-process with the message. */
interface BroadcastContext {
  table: PgTable
  row: Record<string, unknown>
  event: ModelEvent
  /** For `updated`: the row before the update. */
  previous?: Record<string, unknown>
}

/** A `{ field: value }` scope checked against a row in memory; `undefined` for SQL or callbacks. */
function matchesInMemory(row: Record<string, unknown>, where: unknown): boolean | undefined {
  if (where === undefined) return true
  if (!where || typeof where !== 'object' || Array.isArray(where) || 'getSQL' in (where as object) || typeof where === 'function') return undefined
  for (const [key, expected] of Object.entries(where as Record<string, unknown>)) {
    // A scope field without a value (`{ authorId: ctx.user?.id }` for a visitor) matches nothing.
    if (expected === undefined) return false
    const actual = row[key]
    if (expected === null ? actual !== null && actual !== undefined : Array.isArray(expected) ? !expected.includes(actual) : actual !== expected) return false
  }
  return true
}

/** Whether `actor` may see `row` under the policy: in `scope` and passing `view`. `undefined` when it can't be told without the database. */
async function visibleInMemory(policy: NonNullable<ReturnType<typeof getModelMeta>['policy']>, actor: ModelActor, table: PgTable, row: Record<string, unknown>): Promise<boolean | undefined> {
  if (policy.scope) {
    const inScope = matchesInMemory(row, await policy.scope(policyContext(actor)))
    if (inScope !== true) return inScope
  }
  return useModel(table, { actor }).can('view', row as Row<PgTable>)
}

/** Identifies a subscriber for memoizing: the same user with the same access gets the same answer. */
function actorKey(actor: ModelActor): string {
  const { access } = actor
  const org = actor.organization ? `${actor.organization.id}:${actor.organization.role}` : ''
  return `${actor.user?.id ?? ''}|${access.isSuperuser ? 1 : 0}${access.isStaff ? 1 : 0}|${[...access.permissions].sort().join(',')}|${org}`
}

type BroadcastVerdict = boolean | { idOnly: Record<string, unknown> }

// Per message object, the verdict per subscriber identity: N connections of one user with the same
// permissions cost one check. Kept as long as the message is (history, delivery queues).
const verdicts = new WeakMap<RealtimeMessage, Map<string, Promise<BroadcastVerdict>>>()

/**
 * Whether a subscriber may receive a model broadcast under the model's row-level policy: the row
 * must be in their `scope` and pass `view`. Returns `{ idOnly }` (the primary key) when the subscriber should hear
 * that the row is gone from their view, but nothing more: an update that took the row out of their
 * view (they could see it before), or a row that left when Knit can't tell whether they could see
 * it (an SQL scope, for which the old row can't be checked; a deleted row without its context).
 *
 * The row published in this process is checked in memory. A model message without it (a replay
 * after the context was dropped, or a message from another instance through the postgres backend)
 * is checked against the database by primary key. A model message for a table this process does
 * not know is denied when it was published under a policy. Plain `publish()` messages are not
 * filtered here. Pass the message (or, for a message published here, its id).
 * @internal
 */
export async function broadcastAllowed(message: RealtimeMessage | string, subscriber: { user: { id: string } | null, access: AuthAccess, organization?: ActorOrganization | null }): Promise<BroadcastVerdict> {
  const actor: ModelActor = { user: subscriber.user as ModelActor['user'], access: subscriber.access, organization: subscriber.organization ?? null }
  if (typeof message === 'string') return decide(message, undefined, undefined, actor)
  // Not a model message (no marker, no context): left to the channel's rules, nothing to memoize.
  if (!message.model && !localMessageContext(message.id)) return true
  let byActor = verdicts.get(message)
  if (!byActor) {
    byActor = new Map()
    verdicts.set(message, byActor)
  }
  const key = actorKey(actor)
  let verdict = byActor.get(key)
  if (!verdict) {
    verdict = decide(message.id, message.event, message.model, actor)
    byActor.set(key, verdict)
    // A failed check is not remembered: the next subscriber tries again.
    verdict.catch(() => byActor.delete(key))
  }
  return verdict
}

async function decide(id: string, event: string | undefined, marker: RealtimeModelMarker | undefined, actor: ModelActor): Promise<BroadcastVerdict> {
  const local = localMessageContext(id) as BroadcastContext | undefined
  if (local) return decideInProcess(local, actor)
  if (!marker) return true
  const table = broadcastTable(marker.table)
  // Fail closed: the publisher had a policy, and this process can't apply it.
  if (!table) return !marker.policy
  const policy = getModelMeta(table).policy
  if (!policyApplies(policy, actor)) return true
  const idOnly = { idOnly: { [marker.key]: marker.id } }
  // The row is gone; whether the subscriber could see it can't be told any more.
  if (event === 'deleted') return idOnly
  // The row as it is now, within the subscriber's scope and passing `view` (one query).
  const row = await useModel(table, { actor }).first({ where: { [marker.key]: marker.id } as WhereInput<PgTable> })
  if (row) return true
  return event === 'updated' ? idOnly : false
}

async function decideInProcess(local: BroadcastContext, actor: ModelActor): Promise<BroadcastVerdict> {
  const policy = getModelMeta(local.table).policy
  if (!policyApplies(policy, actor)) return true
  const { key } = primaryKeyOf(local.table)
  let visible = await visibleInMemory(policy, actor, local.table, local.row)
  if (visible === undefined) {
    // An SQL or callback scope: ask the database. A deleted row can't be checked any more.
    if (local.event === 'deleted') return { idOnly: { [key]: local.row[key] } }
    visible = await useModel(local.table, { actor }).exists({ [key]: local.row[key] } as WhereInput<PgTable>)
      && await useModel(local.table, { actor }).can('view', local.row as Row<PgTable>)
  }
  if (visible) return true
  if (local.event !== 'updated') return false
  // Gone from this subscriber's view: say so if they saw it before, or if that can't be told.
  const before = local.previous ? await visibleInMemory(policy, actor, local.table, local.previous) : undefined
  return before === false ? false : { idOnly: { [key]: local.row[key] } }
}
