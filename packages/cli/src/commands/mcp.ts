/**
 * `manage mcp`: a Model Context Protocol server (stdio) that lets coding agents ask the project
 * about itself: models, resources, routes, checks, migrations and Knit's own guides.
 *
 * Every tool is read-only and runs the matching `manage … --json` command in a child process, so
 * tools never share module state and nothing but JSON-RPC reaches stdout. Register it with
 * `{ "command": "pnpm", "args": ["-s", "manage", "mcp"] }` (`-s` keeps pnpm's banner off stdout).
 */
import { spawn } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { resolveSettings } from '@knit-framework/core/kernel/settings'
import { defineCommand } from 'citty'
import { basename, dirname, join } from 'pathe'
import { z } from 'zod'

/** The `knit` bin: it registers tsx itself, so children need no loader flags. */
const CLI_BIN = fileURLToPath(new URL('../../bin/knit.mjs', import.meta.url))
const SECTIONS = ['apps', 'models', 'admin', 'resources', 'tasks', 'channels', 'routes', 'commands', 'migrations', 'settings', 'warnings'] as const

/** Runs `knit <args>` in a child process. */
function runManage(args: string[], cwd: string): Promise<{ code: number, stdout: string, stderr: string }> {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(process.execPath, [CLI_BIN, ...args], {
      cwd,
      env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let stdout = ''
    let stderr = ''
    child.stdout.on('data', (c: Buffer) => { stdout += c.toString() })
    child.stderr.on('data', (c: Buffer) => { stderr += c.toString() })
    child.once('error', reject)
    child.once('exit', code => resolvePromise({ code: code ?? 1, stdout, stderr }))
  })
}

/** The JSON document a `--json` command printed (ignoring any line before it). */
function parseJson(stdout: string): unknown {
  const start = stdout.search(/^[[{]/m)
  return JSON.parse(start >= 0 ? stdout.slice(start) : stdout)
}

function coreDocsDir(root: string): string | undefined {
  try {
    return join(dirname(createRequire(join(root, 'package.json')).resolve('@knit-framework/core/package.json')), 'docs')
  }
  catch {
    return undefined
  }
}

type ToolResult = { content: { type: 'text', text: string }[], isError?: boolean }

const text = (value: unknown): ToolResult => ({
  content: [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) }],
})

async function manageJson(args: string[], cwd: string, allowFailure = false): Promise<ToolResult> {
  const { code, stdout, stderr } = await runManage(args, cwd)
  try {
    const result = text(parseJson(stdout))
    return code === 0 || allowFailure ? result : { ...result, isError: true }
  }
  catch {
    return { ...text(`pnpm manage ${args.join(' ')} failed (exit ${code}):\n${(stderr || stdout).trim()}`), isError: true }
  }
}

async function manageText(args: string[], cwd: string): Promise<ToolResult> {
  const { code, stdout, stderr } = await runManage(args, cwd)
  const output = `${stdout}${stderr ? `\n${stderr}` : ''}`.trim()
  return code === 0 ? text(output) : { ...text(output || `exit ${code}`), isError: true }
}

export default defineCommand({
  meta: {
    name: 'mcp',
    description: 'Run a Model Context Protocol server (stdio) that describes this project to coding agents.',
  },
  async run() {
    const settings = resolveSettings(process.cwd())
    if (!settings) throw new Error('Run `manage mcp` inside a Knit project.')
    const root = settings.root
    // The Knit repo has docs/ at its root; projects get the guides inside @knit-framework/core.
    const docsDir = [join(root, 'docs'), coreDocsDir(root)].find(d => d && existsSync(d)) ?? join(root, 'docs')
    const guides = existsSync(docsDir) ? readdirSync(docsDir).filter(f => f.endsWith('.md')).map(f => basename(f, '.md')).sort() : []

    const server = new McpServer(
      { name: 'knit', version: '1.0.0' },
      {
        instructions: [
          'Knit is a Django-inspired TypeScript framework on Nuxt: layers are apps, Drizzle tables are models,',
          'the admin is generated, `pnpm manage` is the CLI. Start with knit_describe to learn the project',
          '(models with columns and relations, resources with permissions, routes, tasks), knit_docs for',
          'how-to guides, and knit_check after changes. All tools are read-only; make changes with your',
          'editor and the CLI (`pnpm manage makemigrations`, `pnpm manage migrate`).',
        ].join(' '),
      },
    )
    const readOnly = { readOnlyHint: true, openWorldHint: false }

    server.registerTool('knit_describe', {
      title: 'Describe the project',
      description: 'Apps (layers) with app labels, models (tables, columns, foreign keys, relations usable in `with`), admin registrations, '
        + 'resources (REST URLs, fields, permission rules), tasks, realtime channels, pages and API routes, manage commands and migration status. '
        + 'Pass `section` to get one part only.',
      inputSchema: { section: z.enum(SECTIONS).optional().describe('Return only this part of the description') },
      annotations: readOnly,
    }, async ({ section }) => {
      const result = await manageJson(['describe', '--json'], root)
      if (!section || result.isError) return result
      const full = JSON.parse(result.content[0]!.text) as Record<string, unknown>
      return text({ [section]: full[section] ?? null })
    })

    server.registerTool('knit_model', {
      title: 'One model',
      description: 'Columns, foreign keys, relations, permissions and admin slug of one model, by export name (`post`), table (`blog_post`) or admin slug.',
      inputSchema: { name: z.string().describe('Export name, SQL table name or admin slug') },
      annotations: readOnly,
    }, async ({ name }) => {
      const result = await manageJson(['describe', '--json', '--no-migrations'], root)
      if (result.isError) return result
      const { models } = JSON.parse(result.content[0]!.text) as { models: { export: string, table: string, admin?: string }[] }
      const model = models.find(m => m.export === name || m.table === name || m.admin === name)
      return model
        ? text(model)
        : { ...text(`No model "${name}". Known: ${models.map(m => m.export).join(', ')}`), isError: true }
    })

    server.registerTool('knit_check', {
      title: 'Check the project',
      description: 'Runs `pnpm manage check`: schema clashes and app prefixes, admin field names, layers missing from extends, '
        + 'pending migrations, admin user. `deploy: true` adds production settings checks. Run it after changes.',
      inputSchema: { deploy: z.boolean().optional().describe('Also check production settings') },
      annotations: readOnly,
    }, async ({ deploy }) => manageJson(['check', '--json', ...(deploy ? ['--deploy'] : [])], root, true))

    server.registerTool('knit_migrations', {
      title: 'Migration status',
      description: 'Every migration and whether it is applied (works while `pnpm dev` runs).',
      annotations: readOnly,
    }, async () => manageJson(['showmigrations', '--json'], root))

    server.registerTool('knit_pending_migration_sql', {
      title: 'Preview makemigrations',
      description: 'The SQL `pnpm manage makemigrations` would generate for the current schema, without writing anything. '
        + 'Empty when the migrations match the schema.',
      annotations: readOnly,
    }, async () => manageText(['makemigrations', '--dry-run'], root))

    server.registerTool('knit_sqlmigrate', {
      title: 'SQL of a migration',
      description: 'The SQL of one migration, by name or number (`0003`).',
      inputSchema: { name: z.string().describe('Migration name or number, e.g. 0003') },
      annotations: readOnly,
    }, async ({ name }) => manageText(['sqlmigrate', name], root))

    server.registerTool('knit_docs', {
      title: 'Knit guides',
      description: `Knit's guides (Markdown). Without \`topic\`, lists them. Topics: ${guides.join(', ')}.`,
      inputSchema: { topic: z.string().optional().describe('Guide name, e.g. models, admin, resources, testing') },
      annotations: readOnly,
    }, async ({ topic }) => {
      if (!topic) return text({ guides, hint: 'Call knit_docs with a topic, e.g. { "topic": "models" }.' })
      const wanted = topic.replace(/\.md$/, '').toLowerCase()
      const name = guides.find(g => g.toLowerCase() === wanted)
      if (!name) return { ...text(`No guide "${topic}". Guides: ${guides.join(', ')}`), isError: true }
      return text(readFileSync(join(docsDir, `${name}.md`), 'utf8'))
    })

    await server.connect(new StdioServerTransport())
    // Keep running until the client closes stdin.
    await new Promise<void>(resolvePromise => process.stdin.once('close', resolvePromise))
  },
})
