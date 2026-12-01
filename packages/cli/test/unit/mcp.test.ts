import { mkdirSync, mkdtempSync, realpathSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { dirname, join } from 'pathe'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { cliVersion, describeCacheKey, guideFile, groupGuideNames, guidesDir, KeyedCache, listGuides, readReference, READ_TOOLS, searchReference, WRITE_TOOLS, type DescribeCachePaths } from '../../src/commands/mcp'

const repoRoot = join(import.meta.dirname, '../../../..')
const CLI_BIN = fileURLToPath(new URL('../../bin/knit.mjs', import.meta.url))

function write(file: string, content = ''): void {
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, content)
}

/** Sets a file's modification time `seconds` after now (file systems differ in mtime resolution). */
function touch(path: string, seconds: number): void {
  const when = new Date(Date.now() + seconds * 1000)
  utimesSync(path, when, when)
}

let dir: string
beforeEach(() => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), 'knit-mcp-')))
})
afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

describe('guides directory', () => {
  const installCore = (): string => {
    const core = join(dir, 'node_modules', '@knit-framework', 'core')
    write(join(core, 'package.json'), JSON.stringify({ name: '@knit-framework/core', version: '0.0.0', exports: { './package.json': './package.json' } }))
    write(join(core, 'docs', 'models.md'), '# Models\n')
    write(join(core, 'docs', 'admin.md'), '# Admin\n')
    return join(core, 'docs')
  }

  it('reads the guides from @knit-framework/core, not from the project\'s own docs folder', () => {
    write(join(dir, 'package.json'), '{}')
    write(join(dir, 'docs', 'our-runbook.md'), '# Ours\n')
    const coreDocs = installCore()
    expect(guidesDir(dir)).toBe(coreDocs)
    expect(listGuides(guidesDir(dir))).toEqual(['admin', 'models'])
  })

  it('never falls back to the project\'s docs folder', () => {
    write(join(dir, 'package.json'), '{}')
    write(join(dir, 'docs', 'our-runbook.md'), '# Ours\n')
    // Without @knit-framework/core in the project there are no guides (the test runner may still
    // resolve the workspace's copy; either way it is not the project's folder).
    expect(guidesDir(dir)).not.toBe(join(dir, 'docs'))
    expect(listGuides(guidesDir(dir))).not.toContain('our-runbook')
    expect(listGuides(undefined)).toEqual([])
    expect(listGuides(join(dir, 'missing'))).toEqual([])
  })

  it('lists the pages of sections (folders) by path, with the overview as the section itself', () => {
    const docs = join(dir, 'docs')
    write(join(docs, 'models.md'), '# Models\n')
    write(join(docs, 'README.md'), '# Index\n')
    write(join(docs, 'errors', 'index.md'), '# Errors\n')
    write(join(docs, 'errors', 'KNIT_E1001.md'), '# E1001\n')
    write(join(docs, 'errors', 'README.md'), '# not a guide\n')
    write(join(docs, 'deployment', 'files', 'fly.md'), '# a config file, not a guide\n')
    write(join(docs, 'screenshots', 'x.md'), '# no\n')
    const guides = listGuides(docs)
    expect(guides).toEqual(['errors', 'errors/KNIT_E1001', 'models'])
    expect(groupGuideNames(guides)).toEqual({ guides: ['errors', 'models'], sections: { errors: ['errors/KNIT_E1001'] } })
    expect(guideFile(docs, 'errors')).toBe(join(docs, 'errors', 'index.md'))
    expect(guideFile(docs, 'errors/KNIT_E1001')).toBe(join(docs, 'errors', 'KNIT_E1001.md'))
  })

  it('uses <root>/docs in the Knit repository itself', () => {
    write(join(dir, 'package.json'), '{}')
    write(join(dir, 'packages', 'core', 'package.json'), '{}')
    write(join(dir, 'docs', 'models.md'), '# Models\n')
    installCore()
    expect(guidesDir(dir)).toBe(join(dir, 'docs'))
    expect(guidesDir(repoRoot)).toBe(join(repoRoot, 'docs'))
    expect(listGuides(guidesDir(repoRoot))).toEqual(expect.arrayContaining(['models', 'resources', 'ai-agents']))
  })
})

describe('describe cache', () => {
  let paths: DescribeCachePaths
  beforeEach(() => {
    paths = { appDir: join(dir, 'apps/web'), layersDir: join(dir, 'layers'), migrationsDir: join(dir, 'apps/web/server/database/migrations') }
    write(join(dir, 'package.json'), '{}')
    write(join(dir, 'apps/web/nuxt.config.ts'))
    write(join(dir, 'apps/web/app/pages/index.vue'))
    write(join(dir, 'apps/web/server/database/migrations/0000_initial.sql'))
    write(join(dir, 'layers/blog/nuxt.config.ts'))
    write(join(dir, 'layers/blog/admin.ts'))
    write(join(dir, 'layers/blog/server/database/schema.ts'))
    write(join(dir, 'layers/blog/server/resources/posts.ts'))
    write(join(dir, 'layers/blog/commands/publish.ts'))
    write(join(dir, 'layers/blog/app/components/Header.vue'))
  })
  const key = (): string => describeCacheKey(dir, paths)

  it('is stable while nothing changes', () => {
    expect(key()).toBe(key())
  })

  it('changes when a file describe depends on changes', () => {
    const files = [
      'layers/blog/server/database/schema.ts',
      'layers/blog/server/resources/posts.ts',
      'layers/blog/admin.ts',
      'layers/blog/nuxt.config.ts',
      'layers/blog/commands/publish.ts',
      'apps/web/app/pages/index.vue',
      'apps/web/nuxt.config.ts',
      'apps/web/server/database/migrations/0000_initial.sql',
      'package.json',
    ]
    files.forEach((file, index) => {
      const before = key()
      touch(join(dir, file), 10 * (index + 1))
      expect(key(), file).not.toBe(before)
    })
  })

  it('changes when a file is added or removed, and when a new layer appears', () => {
    let before = key()
    write(join(dir, 'layers/blog/server/tasks/stats.ts'))
    expect(key()).not.toBe(before)

    before = key()
    rmSync(join(dir, 'layers/blog/server/resources/posts.ts'))
    expect(key()).not.toBe(before)

    before = key()
    write(join(dir, 'layers/shop/nuxt.config.ts'))
    expect(key()).not.toBe(before)

    before = key()
    write(join(dir, 'apps/docs/nuxt.config.ts'))
    expect(key()).not.toBe(before)
  })

  it('ignores node_modules, build output and unrelated files', () => {
    const entries = (): string => key().split(':')[1]!
    const before = entries()
    write(join(dir, 'layers/blog/server/node_modules/pkg/index.ts'))
    write(join(dir, 'layers/blog/server/.nuxt/types.d.ts'))
    write(join(dir, 'layers/blog/app/components/Card.vue'))
    write(join(dir, 'README.md'))
    touch(join(dir, 'README.md'), 500)
    // Creating those folders touched `server/` and `app/`; put their times back.
    for (const folder of ['layers/blog/server', 'layers/blog/app', 'layers/blog']) touch(join(dir, folder), -60)
    touch(join(dir, 'layers/blog/server/node_modules/pkg/index.ts'), 500)
    const rebased = key()
    touch(join(dir, 'layers/blog/server/node_modules/pkg/index.ts'), 900)
    touch(join(dir, 'layers/blog/server/.nuxt/types.d.ts'), 900)
    touch(join(dir, 'layers/blog/app/components/Card.vue'), 900)
    expect(key()).toBe(rebased)
    expect(entries()).toBe(before)
  })

  it('follows extra layer folders', () => {
    write(join(dir, 'packages/core/nuxt.config.ts'))
    write(join(dir, 'packages/core/server/api/health.get.ts'))
    const withCore = (): string => describeCacheKey(dir, { ...paths, layerDirs: [join(dir, 'packages/core')] })
    expect(withCore()).not.toBe(key())
    const before = withCore()
    touch(join(dir, 'packages/core/server/api/health.get.ts'), 50)
    expect(withCore()).not.toBe(before)
  })

  it('reloads only when the key changes', async () => {
    let loads = 0
    const cache = new KeyedCache<{ n: number }>(() => key(), async () => ({ n: ++loads }))
    expect(await cache.get()).toEqual({ n: 1 })
    expect(await cache.get()).toEqual({ n: 1 })
    expect(loads).toBe(1)

    touch(join(dir, 'layers/blog/server/database/schema.ts'), 30)
    expect(await cache.get()).toEqual({ n: 2 })
    expect(await cache.get()).toEqual({ n: 2 })

    cache.invalidate()
    expect(await cache.get()).toEqual({ n: 3 })
    expect(loads).toBe(3)
  })

  it('shares one load between concurrent calls, does not keep a failed load, and re-keys with the loaded value', async () => {
    let loads = 0
    let fail = true
    const seenValues: (number | undefined)[] = []
    const cache = new KeyedCache<number>((value) => {
      seenValues.push(value)
      return key()
    }, async () => {
      loads++
      if (fail) throw new Error('boom')
      return loads
    })
    await expect(cache.get()).rejects.toThrow('boom')
    fail = false
    const [a, b] = await Promise.all([cache.get(), cache.get()])
    expect([a, b]).toEqual([2, 2])
    expect(loads).toBe(2)
    expect(await cache.get()).toBe(2)
    expect(seenValues).toContain(2)
  })

  it('does not keep a value loaded while files were changing', async () => {
    let loads = 0
    const cache = new KeyedCache<number>(() => key(), async () => {
      loads++
      if (loads === 1) touch(join(dir, 'layers/blog/admin.ts'), 200)
      return loads
    })
    expect(await cache.get()).toBe(1)
    expect(await cache.get()).toBe(2)
    expect(await cache.get()).toBe(2)
  })
})

describe('MCP server (this repository, over stdio)', () => {
  const clients: Client[] = []
  async function connect(args: string[] = []): Promise<Client> {
    const client = new Client({ name: 'knit-test', version: '0.0.0' })
    clients.push(client)
    await client.connect(new StdioClientTransport({ command: process.execPath, args: [CLI_BIN, 'mcp', ...args], cwd: repoRoot, stderr: 'pipe' }))
    return client
  }

  let client: Client
  beforeAll(async () => {
    client = await connect()
  }, 30_000)
  afterAll(async () => {
    await Promise.all(clients.map(c => c.close()))
  })

  it('reports the CLI version and lists the read tools, each with an output schema, and no write tools', async () => {
    expect(client.getServerVersion()).toMatchObject({ name: 'knit', version: cliVersion() })
    expect(client.getInstructions()).toContain('read-only')
    const { tools } = await client.listTools()
    const names = tools.map(t => t.name)
    expect(names).toEqual(expect.arrayContaining([...READ_TOOLS]))
    for (const name of WRITE_TOOLS) expect(names).not.toContain(name)
    for (const tool of tools) {
      expect(tool.outputSchema, tool.name).toMatchObject({ type: 'object' })
      expect(tool.annotations?.readOnlyHint, tool.name).toBe(true)
    }
  })

  it('knit_describe returns structured content (and the same JSON as text)', async () => {
    const result = await client.callTool({ name: 'knit_describe', arguments: { section: 'models' } })
    expect(result.isError).toBeFalsy()
    const structured = result.structuredContent as { models: { table: string, columns: unknown[] }[] }
    expect(structured.models.map(m => m.table)).toContain('blog_post')
    const content = result.content as { type: string, text: string }[]
    expect(JSON.parse(content[0]!.text)).toEqual(structured)

    // Served from the cached document: one resource with its endpoints.
    const resource = await client.callTool({ name: 'knit_resource', arguments: { slug: 'comments' } })
    expect(resource.isError).toBeFalsy()
    const comments = resource.structuredContent as { url: string, writable: string[], permissions: Record<string, string>, endpoints: { method: string, path: string }[] }
    expect(comments).toMatchObject({ url: '/api/r/comments', permissions: { create: 'authenticated' } })
    expect(comments.endpoints.map(e => `${e.method} ${e.path}`)).toEqual(expect.arrayContaining(['POST /api/r/comments', 'PATCH /api/r/comments/:id', 'GET /api/r/comments/_schema']))

    const routes = await client.callTool({ name: 'knit_routes', arguments: { kind: 'resources' } })
    const listed = routes.structuredContent as { resources: { path: string }[], pages?: unknown }
    expect(listed.pages).toBeUndefined()
    expect(listed.resources.map(r => r.path)).toEqual(expect.arrayContaining(['/api/r/openapi.json', '/api/r/posts/:id']))

    const missing = await client.callTool({ name: 'knit_resource', arguments: { slug: 'nope' } })
    expect(missing.isError).toBe(true)
  }, 60_000)

  it('says when no dev server runs, instead of failing, for the dev-server tools', async () => {
    for (const name of ['knit_errors', 'knit_outbox', 'knit_tasks']) {
      const result = await client.callTool({ name, arguments: {} })
      expect(result.isError, name).toBeFalsy()
      // A dev server may be running on the developer's machine; either answer is valid.
      expect(result.structuredContent, name).toMatchObject({ running: expect.any(Boolean) })
    }
  })

  it('serves the guides as Markdown resources', async () => {
    const { resourceTemplates } = await client.listResourceTemplates()
    expect(resourceTemplates.map(t => t.uriTemplate)).toContain('knit://docs/{+topic}')
    const { resources } = await client.listResources()
    const uris = resources.map(r => r.uri)
    expect(uris).toEqual(expect.arrayContaining(['knit://describe', 'knit://agents', 'knit://docs/models', 'knit://docs/resources']))
    expect(resources.find(r => r.uri === 'knit://docs/models')?.mimeType).toBe('text/markdown')

    const { contents } = await client.readResource({ uri: 'knit://docs/models' })
    expect(contents[0]).toMatchObject({ uri: 'knit://docs/models', mimeType: 'text/markdown' })
    // A page inside a section (a folder under docs/), e.g. errors/KNIT_E1001.
    const page = listGuides(guidesDir(repoRoot)).find(name => name.includes('/'))
    expect(page, 'the repository\'s docs have at least one section').toBeDefined()
    const nested = await client.readResource({ uri: `knit://docs/${page}` })
    expect(nested.contents[0]).toMatchObject({ uri: `knit://docs/${page}`, mimeType: 'text/markdown' })
    expect((contents[0] as { text: string }).text).toMatch(/^# /m)

    const agents = await client.readResource({ uri: 'knit://agents' })
    expect((agents.contents[0] as { text: string }).text).toContain('AGENTS.md')

    const docs = await client.callTool({ name: 'knit_docs', arguments: {} })
    expect((docs.structuredContent as { guides: string[] }).guides).toContain('models')
  })

  it('lists the write tools with --allow-writes', async () => {
    const writer = await connect(['--allow-writes'])
    expect(writer.getInstructions()).toContain('Write tools are enabled')
    const { tools } = await writer.listTools()
    const names = tools.map(t => t.name)
    expect(names).toEqual(expect.arrayContaining([...READ_TOOLS, ...WRITE_TOOLS]))
    for (const name of WRITE_TOOLS) {
      expect(tools.find(t => t.name === name)?.annotations, name).toMatchObject({ readOnlyHint: false, destructiveHint: false })
    }
  }, 30_000)
})

describe('API reference lookups', () => {
  const entries = readReference(guidesDir(repoRoot))

  it('reads the generated reference: symbols, components, commands and settings', () => {
    expect(entries?.length).toBeGreaterThan(100)
    expect(searchReference(entries!, { symbol: 'defineResource' })[0]).toMatchObject({ name: 'defineResource', kind: 'function' })
    expect(searchReference(entries!, { symbol: 'KnitModelForm' })[0]).toMatchObject({ kind: 'component' })
    expect(searchReference(entries!, { symbol: 'makemigrations' })[0]).toMatchObject({ kind: 'command' })
    expect(searchReference(entries!, { symbol: 'NUXT_KNIT_TASKS_BACKEND' })[0]).toMatchObject({ kind: 'setting' })
  })

  it('searches names and summaries for every word', () => {
    const found = searchReference(entries!, { query: 'permission' })
    expect(found.length).toBeGreaterThan(0)
    expect(found.every(e => `${e.name} ${e.summary}`.toLowerCase().includes('permission'))).toBe(true)
    expect(searchReference(entries!, { query: '' })).toEqual([])
  })
})
