import { readFileSync } from 'node:fs'
import { getTableName, sql } from 'drizzle-orm'
import type { PgTable } from 'drizzle-orm/pg-core'
import { columnsOf, primaryKeyOf, sortByDependencies, tablesOf } from '@knit-framework/core/models'
import { defineCommand } from 'citty'
import { consola } from 'consola'
import { resolve } from 'pathe'
import { closeProjectDatabase, openProjectDatabase } from '../database'
import { deserializeValue, sequenceResetSql, type FixtureRecord } from '../fixtures'
import { loadProject } from '../project'
import { knitError } from '@knit-framework/core/errors'

const CHUNK = 500

function readFixture(file: string): FixtureRecord[] {
  let data: unknown
  try {
    data = JSON.parse(readFileSync(file, 'utf8'))
  }
  catch (error) {
    throw knitError('KNIT_E2008', `Could not read fixture ${file}: ${error instanceof Error ? error.message : String(error)}`)
  }
  if (!Array.isArray(data)) throw knitError('KNIT_E2008', `Fixture ${file} must be a JSON array of { model, pk, fields }.`)
  return data.map((item: unknown, index): FixtureRecord => {
    const record = item as Partial<FixtureRecord> | null
    if (!record || typeof record.model !== 'string' || record.pk === undefined || typeof record.fields !== 'object' || record.fields === null) {
      throw knitError('KNIT_E2008', `Fixture ${file}, item ${index}: expected { model, pk, fields }.`)
    }
    return { model: record.model, pk: record.pk, fields: record.fields }
  })
}

export default defineCommand({
  meta: {
    name: 'loaddata',
    description: 'Load JSON fixtures (from dumpdata): upserts by primary key, in foreign-key order, in one transaction.',
  },
  args: {
    files: { type: 'positional', description: 'Fixture file(s)', required: true },
    json: { type: 'boolean', description: 'Print JSON: { objects, tables, fixtures }', default: false },
  },
  async run({ args }) {
    const files = args._.map(f => resolve(process.cwd(), String(f)))
    const records = files.flatMap(readFixture)

    const project = await loadProject()
    const { db, schema } = await openProjectDatabase(project)
    try {
      const all = Object.values(tablesOf(schema))
      const byName = new Map<string, PgTable>(all.map(t => [getTableName(t), t]))
      for (const [key, table] of Object.entries(tablesOf(schema))) if (!byName.has(key)) byName.set(key, table)

      const grouped = new Map<PgTable, FixtureRecord[]>()
      for (const record of records) {
        const table = byName.get(record.model)
        if (!table) throw knitError('KNIT_E2008', `Unknown model "${record.model}" in fixture.`)
        const list = grouped.get(table) ?? []
        list.push(record)
        grouped.set(table, list)
      }

      const ordered = sortByDependencies([...grouped.keys()])
      await db.transaction(async (tx) => {
        for (const table of ordered) {
          const columns = columnsOf(table)
          const { key: pkKey, column: pkColumn } = primaryKeyOf(table)
          const rows = grouped.get(table)!.map((record) => {
            const row: Record<string, unknown> = { [pkKey]: deserializeValue(pkColumn, record.pk) }
            for (const [key, value] of Object.entries(record.fields)) {
              const column = columns[key]
              if (!column) throw knitError('KNIT_E2008', `Unknown field "${key}" for model "${record.model}".`)
              if (key !== pkKey) row[key] = deserializeValue(column, value)
            }
            return row
          })
          // Upsert: every non-pk column present in the fixture is overwritten from `excluded`.
          const updateKeys = [...new Set(rows.flatMap(r => Object.keys(r)))].filter(k => k !== pkKey)
          const set = Object.fromEntries(
            updateKeys.map(k => [k, sql.raw(`excluded."${columns[k]!.name.replace(/"/g, '""')}"`)]),
          )
          for (let i = 0; i < rows.length; i += CHUNK) {
            const insert = tx.insert(table).values(rows.slice(i, i + CHUNK))
            await (updateKeys.length
              ? insert.onConflictDoUpdate({ target: pkColumn, set })
              : insert.onConflictDoNothing({ target: pkColumn }))
          }
          const reset = sequenceResetSql(table)
          if (reset) await tx.execute(reset)
        }
      })
      if (args.json) console.log(JSON.stringify({ objects: records.length, tables: ordered.length, fixtures: files.length }, null, 2))
      else consola.success(`Installed ${records.length} object(s) into ${ordered.length} table(s) from ${files.length} fixture(s).`)
    }
    finally {
      await closeProjectDatabase(db)
    }
  },
})
