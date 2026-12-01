/**
 * Checks the merged project schema, at server start (from the generated `#knit/schema`) and
 * in the `manage` CLI. Every layer's `schema.ts` is spread into one object for Drizzle, so a
 * clash would otherwise lose a table silently (the later layer wins, `export *` drops the name).
 */
import { getTableName, is } from 'drizzle-orm'
import { PgTable } from 'drizzle-orm/pg-core'
import { setAppLabels } from '../shared/auth'
import { errorDocsUrl, knitError, type KnitErrorCode } from '../shared/errors'

export interface LayerSchemaModule {
  /** Layer name, for messages. */
  layer: string
  /** The layer's app labels; its tables must be named `<label>_<model>`. */
  apps: readonly string[]
  /** The layer's `server/database/schema.ts` module. */
  module: Record<string, unknown>
}

/** One problem in the merged schema. */
export interface LayerSchemaIssue {
  code: KnitErrorCode
  message: string
}

/** Every problem in the merged schema, as human-readable lines (empty when it is fine). */
export function layerSchemaProblems(layers: readonly LayerSchemaModule[]): string[] {
  return layerSchemaIssues(layers).map(issue => issue.message)
}

/** Every problem in the merged schema, with the code of the page that explains it. */
export function layerSchemaIssues(layers: readonly LayerSchemaModule[]): LayerSchemaIssue[] {
  const problems: LayerSchemaIssue[] = []
  // Who exports each value: re-exporting another layer's table (same object) is fine.
  const exporters = new Map<unknown, LayerSchemaModule[]>()
  const byName = new Map<string, { layer: string, value: unknown }>()
  const bySqlName = new Map<string, { layer: string, table: PgTable }>()

  for (const entry of layers) {
    for (const [name, value] of Object.entries(entry.module)) {
      if (name === 'default') continue
      const list = exporters.get(value) ?? []
      list.push(entry)
      exporters.set(value, list)

      const seen = byName.get(name)
      if (seen && seen.value !== value && seen.layer !== entry.layer) {
        problems.push({ code: 'KNIT_E1103', message: `"${name}" is exported by both layer "${seen.layer}" and layer "${entry.layer}": rename one of them.` })
      }
      else if (!seen) {
        byName.set(name, { layer: entry.layer, value })
      }

      if (!is(value, PgTable)) continue
      const sqlName = getTableName(value)
      const other = bySqlName.get(sqlName)
      if (other && other.table !== value) {
        problems.push({ code: 'KNIT_E1104', message: `Table "${sqlName}" is defined twice (layers "${other.layer}" and "${entry.layer}").` })
      }
      else if (!other) {
        bySqlName.set(sqlName, { layer: entry.layer, table: value })
      }
    }
  }

  // App prefix: permissions (`<app>.<action>_<model>`) and admin groups come from the table name.
  for (const [sqlName, { layer, table }] of bySqlName) {
    const owners = exporters.get(table) ?? []
    const labels = owners.flatMap(o => o.apps)
    if (labels.some(l => sqlName.startsWith(`${l}_`) && sqlName.length > l.length + 1)) continue
    const expected = labels.map(l => `"${l}_<model>"`).join(' or ')
    problems.push({
      code: 'KNIT_E1105',
      message: `Table "${sqlName}" (layer "${layer}") must be named ${expected}: Knit derives the app of its permissions `
        + `and admin group from that prefix. Rename the table, or set \`knit: { app: '<prefix>' }\` in the layer's nuxt.config.ts.`,
    })
  }
  return problems
}

/**
 * Throws with every problem listed, or registers the app labels and returns `schema` unchanged
 * (typed as passed, so `Knit.Schema` stays precise).
 */
export function checkLayerSchemas<T>(layers: readonly LayerSchemaModule[], schema: T): T {
  const problems = layerSchemaIssues(layers)
  if (problems[0]) {
    const lines = problems.map(p => `  - ${p.message} (${p.code}: ${errorDocsUrl(p.code)})`)
    throw knitError(problems[0].code, `[knit] The project schema has ${problems.length} problem(s):\n${lines.join('\n')}`)
  }
  setAppLabels(layers.flatMap(l => l.apps))
  return schema
}
