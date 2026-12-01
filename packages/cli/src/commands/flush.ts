import * as p from '@clack/prompts'
import { sortByDependencies, tablesOf } from '@knit-framework/core/models'
import { defineCommand } from 'citty'
import { consola } from 'consola'
import { sql } from 'drizzle-orm'
import { closeProjectDatabase, describeProjectDatabase, openProjectDatabase } from '../database'
import { qualifiedName } from '../fixtures'
import { loadProject } from '../project'

export default defineCommand({
  meta: {
    name: 'flush',
    description: 'Delete every row from every table (keeps the schema and migration history).',
  },
  args: {
    noinput: { type: 'boolean', description: 'Do not ask for confirmation', default: false },
  },
  async run({ args }) {
    const project = await loadProject()
    if (!args.noinput) {
      const ok = await p.confirm({
        message: `This deletes ALL data in ${describeProjectDatabase(project)} (users included). Continue?`,
        initialValue: false,
      })
      if (p.isCancel(ok) || !ok) {
        p.cancel('Flush cancelled.')
        return
      }
    }

    const { db, schema } = await openProjectDatabase(project)
    try {
      const tables = sortByDependencies(Object.values(tablesOf(schema)))
      if (!tables.length) {
        consola.info('No tables to flush.')
        return
      }
      await db.execute(sql.raw(`truncate table ${tables.map(qualifiedName).join(', ')} restart identity cascade`))
      consola.success(`Flushed ${tables.length} table(s).`)
    }
    finally {
      await closeProjectDatabase(db)
    }
  },
})
