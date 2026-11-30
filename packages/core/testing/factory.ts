/**
 * Model factories (Django: factory_boy / model_bakery). Typed against the table.
 *
 * @example
 * const postFactory = defineFactory(post, n => ({ title: `Post ${n}`, slug: `post-${n}` }))
 * const p = await postFactory.create(db, { published: true })
 */
import type { PgDatabase, PgQueryResultHKT, PgTable } from 'drizzle-orm/pg-core'

/** Any pg-core Drizzle database (PGlite or node-postgres). */
type AnyPgDatabase<S extends Record<string, unknown>> = PgDatabase<PgQueryResultHKT, S>

export interface Factory<T extends PgTable> {
  /** Builds an insert payload without touching the database. */
  build(overrides?: Partial<T['$inferInsert']>): T['$inferInsert']
  /** Inserts one row and returns it. */
  create<S extends Record<string, unknown>>(db: AnyPgDatabase<S>, overrides?: Partial<T['$inferInsert']>): Promise<T['$inferSelect']>
  /** Inserts `count` rows and returns them. */
  createMany<S extends Record<string, unknown>>(
    db: AnyPgDatabase<S>,
    count: number,
    overrides?: Partial<T['$inferInsert']>,
  ): Promise<T['$inferSelect'][]>
}

export function defineFactory<T extends PgTable>(
  table: T,
  defaults: (sequence: number) => T['$inferInsert'],
): Factory<T> {
  let sequence = 0
  const build = (overrides: Partial<T['$inferInsert']> = {}): T['$inferInsert'] =>
    ({ ...defaults(++sequence), ...overrides }) as T['$inferInsert']

  return {
    build,
    async create(db, overrides) {
      const [row] = await db.insert(table).values(build(overrides)).returning()
      return row as T['$inferSelect']
    },
    async createMany(db, count, overrides) {
      if (count <= 0) return []
      const values = Array.from({ length: count }, () => build(overrides))
      return (await db.insert(table).values(values).returning()) as T['$inferSelect'][]
    },
  }
}
