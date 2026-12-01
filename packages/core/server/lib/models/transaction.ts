/**
 * Transaction hooks.
 *
 * Every model write runs inside `atomic()`. Code that runs inside it (signal receivers, `clean()`)
 * can defer work until the data is really committed with `onCommit(db, fn)`, using the `db` it was
 * given. Realtime's `broadcastModel()` uses this so subscribers never see a row that was rolled back.
 */
import { AsyncLocalStorage } from 'node:async_hooks'
import { getLogger } from '../logger'
import type { ModelDatabase } from './types'

/** A function deferred with `onCommit`, run once the transaction commits. */
export type CommitCallback = () => void | Promise<void>

const QUEUES_KEY = Symbol.for('knit.models.commitQueues')

/** Pending callbacks per open transaction, on globalThis so every module copy shares them. */
function queues(): WeakMap<object, CommitCallback[]> {
  const store = globalThis as typeof globalThis & { [QUEUES_KEY]?: WeakMap<object, CommitCallback[]> }
  return (store[QUEUES_KEY] ??= new WeakMap())
}

const AMBIENT_KEY = Symbol.for('knit.models.ambientTransaction')

/** The transaction of the model write in progress on this async path, shared by every module copy. */
function ambient(): AsyncLocalStorage<ModelDatabase> {
  const store = globalThis as typeof globalThis & { [AMBIENT_KEY]?: AsyncLocalStorage<ModelDatabase> }
  return (store[AMBIENT_KEY] ??= new AsyncLocalStorage())
}

/**
 * The transaction of the model write running on this async path (inside `clean()`, a validator or a
 * signal receiver), if any. `useModel()` without `{ db }` uses it, so a nested model call joins the
 * write instead of opening a second connection, which would wait on the row lock the write holds
 * (and, on the embedded database, on the write's own connection: a deadlock).
 * @internal
 */
export function ambientTransaction(): ModelDatabase | undefined {
  return ambient().getStore()
}

async function runCallbacks(callbacks: readonly CommitCallback[]): Promise<void> {
  for (const callback of callbacks) {
    try {
      await callback()
    }
    catch (error) {
      // The data is committed; a failing callback must not turn the write into an error.
      getLogger('models').withError(error).error('An on-commit callback failed')
    }
  }
}

/**
 * Runs `work` in a transaction. Callbacks registered with `onCommit(tx, …)` run after the
 * outermost `atomic()` commits, and are dropped if it rolls back. Nested calls (a model write made
 * with `{ db: tx }` from a signal receiver) become savepoints whose callbacks join the outer queue.
 *
 * @example
 * ```ts
 * await atomic(useDB(), async (tx) => {
 *   const order = await useModel(tables.order, { db: tx }).create({ customerId, total: '20.00' })
 *   await useModel(tables.orderLine, { db: tx }).create({ orderId: order.id, sku: 'mug', quantity: 2 })
 * })
 * ```
 */
export async function atomic<R>(db: ModelDatabase, work: (tx: ModelDatabase) => Promise<R>): Promise<R> {
  const outer = queues().get(db)
  const pending: CommitCallback[] = []
  const result = await db.transaction(async (tx) => {
    queues().set(tx, pending)
    return ambient().run(tx, () => work(tx))
  })
  if (outer) outer.push(...pending)
  else await runCallbacks(pending)
  return result
}

/**
 * Runs `callback` once the transaction `db` belongs to has committed. Outside a model
 * transaction it runs right away. Callbacks are awaited
 * in order before the write returns; errors are logged, never thrown.
 *
 * Only transactions opened by `atomic()` (every `useModel` write) are tracked: if you wrap writes
 * in your own `db.transaction()`, callbacks run when the inner model write's savepoint is released.
 */
export async function onCommit(db: ModelDatabase, callback: CommitCallback): Promise<void> {
  const queue = queues().get(db)
  if (queue) queue.push(callback)
  else await runCallbacks([callback])
}

/** True while `db` is a transaction opened by `atomic()`. */
export function inAtomicBlock(db: ModelDatabase): boolean {
  return queues().has(db)
}
