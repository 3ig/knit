/**
 * Row counts for the Knit DevTools tab (dev only). The tab asks every couple of seconds, so a
 * table is counted row by row only while that is cheap: Postgres' own estimate
 * (`pg_class.reltuples`, kept by VACUUM and ANALYZE) is used for tables it puts at
 * `EXACT_COUNT_BELOW` rows or more.
 *
 * @internal
 */
import { sql, type SQL } from 'drizzle-orm'
import { getTableConfig, type PgTable } from 'drizzle-orm/pg-core'

/** Tables estimated below this many rows are counted exactly. */
export const EXACT_COUNT_BELOW = 10_000

/** Row counts by table name, and which of them are estimates. */
export interface DevRowCounts {
  /** Rows per table name; a table that does not exist yet is left out. */
  counts: Map<string, number | null>
  /** The table names whose count is the database's estimate. */
  approximate: Set<string>
}

/** What `devRowCounts()` needs from the database. */
export interface RowCountDatabase {
  execute: (query: SQL) => PromiseLike<{ rows: Record<string, unknown>[] }>
}

/** True when a table must be counted row by row: no estimate yet (`-1`, never analysed) or a small one. */
export function needsExactCount(estimate: number | null | undefined): boolean {
  return estimate === null || estimate === undefined || !Number.isFinite(estimate) || estimate < EXACT_COUNT_BELOW
}

function qualified(table: PgTable): { label: string, ref: SQL, regclass: string } {
  const { name, schema } = getTableConfig(table)
  const quote = (id: string): string => `"${id.replace(/"/g, '""')}"`
  return {
    label: name,
    ref: schema ? sql`${sql.identifier(schema)}.${sql.identifier(name)}` : sql`${sql.identifier(name)}`,
    regclass: schema ? `${quote(schema)}.${quote(name)}` : quote(name),
  }
}

/**
 * Row count per table, in at most two queries: one reads every table's estimate from the catalog
 * (no table is scanned), the second counts only the tables that are small or have no estimate.
 */
export async function devRowCounts(db: RowCountDatabase, tables: readonly PgTable[]): Promise<DevRowCounts> {
  const result: DevRowCounts = { counts: new Map(), approximate: new Set() }
  if (!tables.length) return result
  const refs = tables.map(qualified)
  // NULL for a table that does not exist; -1 for one that was never vacuumed or analysed.
  const estimates = sql.join(refs.map((r, i) => sql`(select c.reltuples::float8 from pg_class c where c.oid = to_regclass(${r.regclass}::text)) as ${sql.identifier(`e${i}`)}`), sql`, `)
  const { rows: [estimated] } = await db.execute(sql`select ${estimates}`)
  const exact: typeof refs = []
  refs.forEach((r, i) => {
    const raw = estimated?.[`e${i}`]
    if (raw === null || raw === undefined) return
    const estimate = Number(raw)
    if (needsExactCount(estimate)) {
      exact.push(r)
      return
    }
    result.counts.set(r.label, Math.round(estimate))
    result.approximate.add(r.label)
  })
  if (!exact.length) return result
  const columns = sql.join(exact.map((r, i) => sql`(select count(*)::int from ${r.ref}) as ${sql.identifier(`c${i}`)}`), sql`, `)
  const { rows } = await db.execute(sql`select ${columns}`)
  exact.forEach((r, i) => result.counts.set(r.label, Number(rows[0]?.[`c${i}`] ?? 0)))
  return result
}
