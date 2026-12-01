import { mkdirSync, writeFileSync } from 'node:fs'
import { asc, getTableName } from 'drizzle-orm'
import { columnsOf, primaryKeyOf } from '@knit-framework/core/models'
import { defineCommand } from 'citty'
import { consola } from 'consola'
import { dirname, relative, resolve } from 'pathe'
import { closeProjectDatabase, openProjectDatabase } from '../database'
import { selectTables, serializeValue, type FixtureRecord } from '../fixtures'
import { loadProject } from '../project'
import { knitError } from '@knit-framework/core/errors'

export default defineCommand({
  meta: {
    name: 'dumpdata',
    description: 'Write table rows as a JSON fixture ([{ model, pk, fields }]) that `loaddata` can read.',
  },
  args: {
    tables: {
      type: 'positional',
      description: 'Layer names, SQL table names or export names (default: every table)',
      required: false,
    },
    output: { type: 'string', alias: 'o', description: 'Write to this file instead of stdout' },
    indent: { type: 'string', description: 'JSON indentation (spaces); 0 for compact', default: '2' },
  },
  async run({ args }) {
    const indent = Number.parseInt(args.indent, 10)
    if (!Number.isInteger(indent) || indent < 0) throw knitError('KNIT_E2001', '--indent must be a non-negative integer.')

    const project = await loadProject()
    const { db, schema } = await openProjectDatabase(project)
    try {
      const tables = await selectTables(project, schema, args._.map(String))
      const records: FixtureRecord[] = []
      for (const table of tables) {
        const { key: pkKey, column: pkColumn } = primaryKeyOf(table)
        const keys = Object.keys(columnsOf(table)).filter(k => k !== pkKey)
        const rows = await db.select().from(table).orderBy(asc(pkColumn)) as Record<string, unknown>[]
        for (const row of rows) {
          records.push({
            model: getTableName(table),
            pk: serializeValue(row[pkKey]),
            fields: Object.fromEntries(keys.map(k => [k, serializeValue(row[k])])),
          })
        }
      }

      const json = JSON.stringify(records, null, indent || undefined)
      if (args.output) {
        const target = resolve(process.cwd(), args.output)
        mkdirSync(dirname(target), { recursive: true })
        writeFileSync(target, `${json}\n`)
        consola.success(`Dumped ${records.length} object(s) from ${tables.length} table(s) to ${relative(process.cwd(), target)}.`)
      }
      else {
        process.stdout.write(`${json}\n`)
      }
    }
    finally {
      await closeProjectDatabase(db)
    }
  },
})
