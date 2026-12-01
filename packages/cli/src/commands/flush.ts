import * as p from '@clack/prompts'
import { sortByDependencies, tablesOf } from '@knit-framework/core/models'
import { defineCommand } from 'citty'
import { consola } from 'consola'
import { getTableName, sql } from 'drizzle-orm'
import { NO_INPUT_ARGS, requireTerminal, wantsInput } from '../auth'
import { closeProjectDatabase, describeProjectDatabase, openProjectDatabase } from '../database'
import { qualifiedName } from '../fixtures'
import { loadProject } from '../project'
import { knitError } from '@knit-framework/core/errors'

export default defineCommand({
  meta: {
    name: 'flush',
    description: 'Delete every row from every table (keeps the schema and migration history).',
  },
  args: {
    ...NO_INPUT_ARGS,
    input: { ...NO_INPUT_ARGS.input, description: 'Ask for confirmation', negativeDescription: 'Do not ask for confirmation (required without a terminal)' },
    json: { type: 'boolean', description: 'Print the result as JSON (needs --no-input)', default: false },
  },
  async run({ args }) {
    const interactive = wantsInput(args)
    if (interactive) {
      if (args.json) throw knitError('KNIT_E2002', '--json prints only JSON, so it cannot ask for confirmation. Add --no-input (or --yes).')
      requireTerminal('flush', 'Pass --no-input (or --yes) to delete all data without confirmation.')
    }
    const project = await loadProject()
    const database = describeProjectDatabase(project)
    if (interactive) {
      const ok = await p.confirm({
        message: `This deletes ALL data in ${database} (users included). Continue?`,
        initialValue: false,
      })
      if (p.isCancel(ok) || !ok) {
        p.cancel('Flush cancelled.')
        process.exit(1)
      }
    }

    const { db, schema } = await openProjectDatabase(project)
    try {
      const tables = sortByDependencies(Object.values(tablesOf(schema)))
      if (tables.length) {
        await db.execute(sql.raw(`truncate table ${tables.map(qualifiedName).join(', ')} restart identity cascade`))
      }
      if (args.json) {
        console.log(JSON.stringify({ flushed: true, database, tables: tables.map(t => getTableName(t)).sort() }, null, 2))
      }
      else if (tables.length) {
        consola.success(`Flushed ${tables.length} table(s).`)
      }
      else {
        consola.info('No tables to flush.')
      }
    }
    finally {
      await closeProjectDatabase(db)
    }
  },
})
