import repl from 'node:repl'
import { defineCommand } from 'citty'
import { consola } from 'consola'
import * as orm from 'drizzle-orm'
import { openProjectDatabase } from '../database'
import { loadProject } from '../project'

const OPERATORS = [
  'sql', 'eq', 'ne', 'gt', 'gte', 'lt', 'lte', 'and', 'or', 'not', 'like', 'ilike', 'inArray',
  'notInArray', 'isNull', 'isNotNull', 'between', 'asc', 'desc', 'count', 'sum', 'avg', 'max', 'min',
] as const

export default defineCommand({
  meta: {
    name: 'shell',
    description: 'Interactive TypeScript-friendly REPL with `db`, every table and Drizzle operators preloaded.',
  },
  async run() {
    const project = await loadProject()
    const { db, schema } = await openProjectDatabase(project)
    const tableNames = Object.keys(schema).filter(k => orm.is(schema[k], orm.Table))

    consola.box([
      'Knit shell — top-level await works.',
      '',
      `db        Drizzle database (${project.schemas.map(s => s.layer).join(', ')})`,
      `tables    ${tableNames.join(', ')}`,
      `operators ${OPERATORS.slice(0, 12).join(', ')}, …`,
      '',
      'Examples:',
      '  await db.select().from(post).limit(5)',
      '  await db.query.post.findMany({ with: { category: true } })',
      "  await db.execute(sql.raw('select now()'))",
    ].join('\n'))

    const server = repl.start({ prompt: 'knit> ', useGlobal: false })
    const ops = Object.fromEntries(OPERATORS.map(name => [name, orm[name]]))
    Object.assign(server.context, { db, schema, ...schema, ...ops })

    await new Promise<void>((resolve) => {
      server.on('exit', resolve)
    })
    await db.$client.close()
  },
})
