import { createInterface } from 'node:readline'
import { defineCommand } from 'citty'
import { consola } from 'consola'
import { closeProjectDatabase, describeProjectDatabase, openProjectDatabase, type ProjectDatabase } from '../database'
import { loadProject } from '../project'

interface StatementResult {
  rows: Record<string, unknown>[]
  fields: string[]
  affectedRows?: number
}

/** Runs one or more SQL statements with the simple query protocol. */
async function runSql(db: ProjectDatabase, text: string): Promise<StatementResult[]> {
  if (db.$backend === 'pglite') {
    const results = await db.$client.exec(text)
    return results.map(r => ({ rows: r.rows as Record<string, unknown>[], fields: r.fields.map(f => f.name), affectedRows: r.affectedRows }))
  }
  // node-postgres returns an array for multi-statement queries.
  const result: unknown = await db.$client.query(text)
  const list = (Array.isArray(result) ? result : [result]) as { rows: Record<string, unknown>[], fields?: { name: string }[], rowCount: number | null }[]
  return list.map(r => ({ rows: r.rows, fields: (r.fields ?? []).map(f => f.name), affectedRows: r.rowCount ?? undefined }))
}

function printResults(results: StatementResult[]): void {
  for (const result of results) {
    if (result.fields.length) {
      if (result.rows.length) console.table(result.rows)
      console.log(`(${result.rows.length} row${result.rows.length === 1 ? '' : 's'})`)
    }
    else {
      console.log(result.affectedRows !== undefined ? `OK, ${result.affectedRows} row(s) affected` : 'OK')
    }
  }
}

const META_HELP = [
  '\\dt [schema]   list tables (default: public)',
  '\\d <table>     describe a table',
  '\\q             quit',
  '\\?             this help',
  'End SQL statements with ";". Several statements per line are fine.',
].join('\n')

function metaCommandSql(input: string): string | undefined {
  const [cmd, arg] = input.trim().split(/\s+/, 2)
  const literal = (v: string): string => `'${v.replace(/'/g, '\'\'')}'`
  if (cmd === '\\dt') {
    return `select table_schema as schema, table_name as name from information_schema.tables `
      + `where table_schema = ${literal(arg ?? 'public')} order by 2`
  }
  if (cmd === '\\d' && arg) {
    const [schema, table] = arg.includes('.') ? arg.split('.', 2) as [string, string] : ['public', arg]
    return `select column_name as column, data_type as type, is_nullable as nullable, column_default as default `
      + `from information_schema.columns where table_schema = ${literal(schema)} and table_name = ${literal(table)} `
      + `order by ordinal_position`
  }
  return undefined
}

export default defineCommand({
  meta: {
    name: 'dbshell',
    description: 'Interactive SQL shell for the project database (PGlite or Postgres).',
  },
  args: {
    command: { type: 'string', alias: 'c', description: 'Run this SQL and exit' },
  },
  async run({ args }) {
    const project = await loadProject()
    const { db } = await openProjectDatabase(project)
    try {
      const execute = async (text: string): Promise<void> => {
        try {
          printResults(await runSql(db, text))
        }
        catch (error) {
          consola.error(error instanceof Error ? error.message : String(error))
          if (args.command) process.exitCode = 1
        }
      }

      if (args.command) {
        await execute(args.command)
        return
      }

      const interactive = process.stdin.isTTY
      if (interactive) consola.info(`${describeProjectDatabase(project)}. Type \\? for help, \\q to quit.`)
      const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: interactive })
      let buffer = ''
      const prompt = (): void => {
        if (interactive) {
          rl.setPrompt(buffer ? 'knit-# ' : 'knit=# ')
          rl.prompt()
        }
      }
      prompt()
      for await (const line of rl) {
        const trimmed = line.trim()
        if (!buffer && trimmed.startsWith('\\')) {
          if (trimmed === '\\q') break
          const query = metaCommandSql(trimmed)
          if (query) await execute(query)
          else console.log(META_HELP)
          prompt()
          continue
        }
        buffer += (buffer ? '\n' : '') + line
        if (buffer.trim().endsWith(';')) {
          const text = buffer
          buffer = ''
          await execute(text)
        }
        prompt()
      }
      rl.close()
      if (buffer.trim()) await execute(buffer)
    }
    finally {
      await closeProjectDatabase(db)
    }
  },
})
