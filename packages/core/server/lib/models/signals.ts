/**
 * Model signals (Django: `django.db.models.signals`). Receivers are connected per table and are
 * awaited in connection order by the model service, inside the write's transaction: a receiver
 * that throws rolls the write back. Use the `db` it receives for any query it makes.
 */
import type { PgTable } from 'drizzle-orm/pg-core'
import { modelRegistry } from './registry'
import type { SignalArgsMap, SignalHandler, SignalName } from './types'

export class ModelSignal<N extends SignalName> {
  constructor(readonly name: N) {}

  private receivers<T extends PgTable>(table: T, create: boolean): Set<SignalHandler<T, N>> | undefined {
    const map = modelRegistry().receivers[this.name]
    let set = map.get(table)
    if (!set && create) {
      set = new Set()
      map.set(table, set)
    }
    return set as Set<SignalHandler<T, N>> | undefined
  }

  /** Connects a receiver for `table`. Returns a function that disconnects it. */
  connect<T extends PgTable>(table: T, handler: SignalHandler<T, N>): () => void {
    this.receivers(table, true)!.add(handler)
    return () => this.disconnect(table, handler)
  }

  disconnect<T extends PgTable>(table: T, handler: SignalHandler<T, N>): boolean {
    return this.receivers(table, false)?.delete(handler) ?? false
  }

  /** True if any receiver is connected for `table`. */
  hasReceivers(table: PgTable): boolean {
    return (this.receivers(table, false)?.size ?? 0) > 0
  }

  /** Calls every receiver for `table`, in order, awaiting each. */
  async send<T extends PgTable>(table: T, args: SignalArgsMap<T>[N]): Promise<void> {
    const set = this.receivers(table, false)
    if (!set) return
    for (const handler of [...set]) await handler(args)
  }
}

export const signals = {
  /** Before a row is inserted or updated. `instance` holds the values about to be written. */
  preSave: new ModelSignal('preSave'),
  /** After a row is inserted or updated. `instance` is the stored row. */
  postSave: new ModelSignal('postSave'),
  /** Before a row is deleted. */
  preDelete: new ModelSignal('preDelete'),
  /** After a row is deleted. */
  postDelete: new ModelSignal('postDelete'),
}
