/**
 * The Knit DevTools tab: who may read it (`devRequestAllowed`), the overview built from the
 * registries (`buildDevOverview`), the build-time route manifest and the broker's subscriber counts.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'pathe'
import { getTableColumns } from 'drizzle-orm'
import { afterAll, describe, expect, it } from 'vitest'
import { blogSchema, coreSchema } from './fixtures'
import { buildDevRoutesManifest, flattenPages, layerOfFile, renderDevRoutesModule } from '../../kernel/devtools'
import { registerAdminModel, type RegisteredAdminModel } from '../../server/lib/admin'
import { buildDevOverview, describeChannelRule, devRequestAllowed, type DevOverviewInput } from '../../server/lib/dev/overview'
import { defineEndpoint, endpointOf, type EndpointRoute } from '../../server/lib/endpoints'
import { DEFAULT_REALTIME_SETTINGS, defineChannel, MemoryBackend, RealtimeBroker } from '../../server/lib/realtime'
import { defineResource, type ResourceDefinition } from '../../server/lib/resources'
import { defineTask } from '../../server/lib/tasks'

describe('devRequestAllowed', () => {
  const token = 'a'.repeat(48)
  const none = { headerToken: undefined, cookieToken: undefined, fetchSite: undefined }

  it('accepts the token header from a non-browser client or a same-origin page', () => {
    expect(devRequestAllowed({ ...none, headerToken: token }, token)).toBe(true)
    expect(devRequestAllowed({ ...none, headerToken: token, fetchSite: 'same-origin' }, token)).toBe(true)
  })

  it('accepts the cookie only on a same-origin browser request', () => {
    expect(devRequestAllowed({ ...none, cookieToken: token, fetchSite: 'same-origin' }, token)).toBe(true)
    expect(devRequestAllowed({ ...none, cookieToken: token }, token)).toBe(false)
    expect(devRequestAllowed({ ...none, cookieToken: token, fetchSite: 'same-site' }, token)).toBe(false)
    expect(devRequestAllowed({ ...none, cookieToken: token, fetchSite: 'none' }, token)).toBe(false)
  })

  it('refuses cross-site requests, wrong tokens and no credentials', () => {
    expect(devRequestAllowed({ ...none, headerToken: token, fetchSite: 'cross-site' }, token)).toBe(false)
    expect(devRequestAllowed({ ...none, cookieToken: token, fetchSite: 'cross-site' }, token)).toBe(false)
    expect(devRequestAllowed({ ...none, headerToken: 'b'.repeat(48) }, token)).toBe(false)
    expect(devRequestAllowed({ ...none, cookieToken: 'short', fetchSite: 'same-origin' }, token)).toBe(false)
    expect(devRequestAllowed({ ...none, fetchSite: 'same-origin' }, token)).toBe(false)
    // No dev token (a production build): nothing matches, not even an empty header.
    expect(devRequestAllowed({ ...none, headerToken: '' }, '')).toBe(false)
  })
})

describe('buildDevOverview', () => {
  const post = registerAdminModel(blogSchema.post) as unknown as RegisteredAdminModel
  const posts = defineResource(blogSchema.post, { slug: 'posts', permissions: { create: 'blog.add_post', update: [ctx => ctx.user !== null, 'staff'] } })
  const wordCount = defineEndpoint({ summary: 'Count words', permission: ['blog.view_post', 'staff'], handler: () => 1 })
  const endpoint: EndpointRoute = { method: 'GET', path: '/api/blog/word-count', file: 'layers/blog/server/api/blog/word-count.get.ts', definition: endpointOf(wordCount)! }
  const nightly = defineTask({ name: 'blog.nightly', description: 'Nightly cleanup', schedule: '0 3 * * *', maxAttempts: 2, run: () => undefined })
  const comments = defineChannel('comments:post:{id}', { authorize: 'public', description: 'Live comments' })
  const inbox = defineChannel('inbox:{userId}')

  function input(overrides: Partial<DevOverviewInput> = {}): DevOverviewInput {
    return {
      tables: [coreSchema.user, blogSchema.post, blogSchema.comment],
      adminModels: [post],
      rowCounts: new Map([['blog_post', 3], ['auth_user', 1]]),
      routes: {
        pages: [{ path: '/blog', file: 'layers/blog/app/pages/blog/index.vue', layer: 'example-blog' }],
        handlers: [
          { method: 'GET', path: '/api/blog/word-count', file: 'layers/blog/server/api/blog/word-count.get.ts', layer: 'example-blog', source: 'file' },
          { method: 'ANY', path: '/api/_knit/health', file: 'packages/core/server/api/_knit/health.get.ts', layer: 'core', source: 'module' },
        ],
      },
      resources: [posts as unknown as ResourceDefinition],
      resourcePrefix: '/api/r',
      endpoints: [endpoint],
      tasks: [nightly],
      taskBackend: 'database',
      queue: { pending: 1, running: 0, succeeded: 4, failed: 1 },
      taskRuns: [{ time: '2026-01-01T00:00:00.000Z', name: 'blog.nightly', id: '1', attempt: 1, ok: true, ms: 12 }],
      mail: [{ time: '2026-01-01T00:00:00.000Z', mailer: 'memory', from: 'a@example.com', to: ['b@example.com'], cc: [], bcc: [], subject: 'Hi', html: '<p>Hi</p>' }],
      errors: [
        { time: '2026-01-01T00:00:00.000Z', status: 500, message: 'boom', code: 'KNIT_E1302', hint: 'Bind a database' },
        { time: '2026-01-01T00:00:01.000Z', status: 500, message: 'plain' },
      ],
      channels: [inbox, comments],
      subscriberCounts: new Map([['comments:post:1', 2], ['comments:post:2', 1], ['inbox:u1', 1], ['inbox:u2', 0], ['nobody:here', 4]]),
      realtimeBackend: 'memory',
      migrations: [{ name: '0000_init', applied: true }, { name: '0001_more', applied: false }],
      now: new Date('2026-01-02T00:00:00.000Z'),
      ...overrides,
    }
  }

  it('lists every table with its admin slug, field count, options and row count', () => {
    const { models, generatedAt } = buildDevOverview(input())
    expect(generatedAt).toBe('2026-01-02T00:00:00.000Z')
    expect(models.map(m => m.table)).toEqual(['auth_user', 'blog_comment', 'blog_post'])
    const blogPost = models.find(m => m.table === 'blog_post')!
    expect(blogPost).toMatchObject({ adminSlug: post.slug, policy: true, softDelete: 'deletedAt', history: true, search: 'search', rows: 3 })
    expect(blogPost.fields).toBe(Object.keys(getTableColumns(blogSchema.post)).length)
    expect(models.find(m => m.table === 'auth_user')).toMatchObject({ adminSlug: null, policy: false, softDelete: null, history: false, search: null, rows: 1 })
    // Not counted (no table yet): null, not 0.
    expect(models.find(m => m.table === 'blog_comment')!.rows).toBeNull()
  })

  it('annotates server routes declared with defineEndpoint and describes resource rules', () => {
    const { routes } = buildDevOverview(input())
    expect(routes.pages).toHaveLength(1)
    expect(routes.api.find(r => r.path === '/api/blog/word-count')).toMatchObject({ permission: 'blog.view_post OR staff', summary: 'Count words', source: 'file' })
    expect(routes.api.find(r => r.path === '/api/_knit/health')).not.toHaveProperty('permission')
    expect(routes.resources).toEqual([{
      slug: 'posts',
      table: 'blog_post',
      url: '/api/r/posts',
      permissions: { list: 'public', retrieve: 'public', create: 'blog.add_post', update: 'custom (may depend on the row) OR staff', delete: 'denied' },
    }])
    expect(routes.endpoints).toEqual([{ method: 'GET', path: '/api/blog/word-count', permission: 'blog.view_post OR staff', summary: 'Count words', file: endpoint.file }])
  })

  it('reports tasks, mail and errors with their documentation links', () => {
    const overview = buildDevOverview(input())
    expect(overview.tasks).toMatchObject({ backend: 'database', queue: { pending: 1, failed: 1 }, registered: [{ name: 'blog.nightly', description: 'Nightly cleanup', schedule: '0 3 * * *', maxAttempts: 2 }] })
    expect(overview.tasks.runs).toHaveLength(1)
    expect(overview.mail[0]?.subject).toBe('Hi')
    expect(overview.errors[0]?.docsUrl).toBe('https://3ig.github.io/knit/docs/errors/KNIT_E1302')
    expect(overview.errors[1]).not.toHaveProperty('docsUrl')
    expect(buildDevOverview(input({ taskBackend: 'immediate', queue: undefined })).tasks).not.toHaveProperty('queue')
  })

  it('counts live subscribers per declared channel pattern', () => {
    const { realtime } = buildDevOverview(input())
    expect(realtime.backend).toBe('memory')
    expect(realtime.channels).toEqual([
      { name: 'comments:post:{id}', description: 'Live comments', authorize: 'public', subscribers: 3, active: [{ name: 'comments:post:1', subscribers: 2 }, { name: 'comments:post:2', subscribers: 1 }] },
      { name: 'inbox:{userId}', authorize: 'authenticated', subscribers: 1, active: [{ name: 'inbox:u1', subscribers: 1 }] },
    ])
    expect(realtime.undeclared).toEqual([{ name: 'nobody:here', subscribers: 4 }])
    expect(describeChannelRule([ctx => ctx.user !== null, 'staff'])).toBe('custom OR staff')
  })

  it('lists pending migrations, or why the status is unavailable', () => {
    expect(buildDevOverview(input()).migrations).toEqual({ entries: [{ name: '0000_init', applied: true }, { name: '0001_more', applied: false }], pending: ['0001_more'] })
    expect(buildDevOverview(input({ migrations: { error: 'no database' } })).migrations).toEqual({ entries: [], pending: [], error: 'no database' })
  })
})

describe('dev routes manifest', () => {
  const root = mkdtempSync(join(tmpdir(), 'knit-devroutes-'))
  afterAll(() => rmSync(root, { recursive: true, force: true }))
  const write = (path: string): string => {
    const full = join(root, path)
    mkdirSync(join(full, '..'), { recursive: true })
    writeFileSync(full, 'export default defineEventHandler(() => 1)\n')
    return full
  }
  const core = { cwd: join(root, 'core'), config: { rootDir: join(root, 'core') }, meta: { name: 'core' } }
  const blog = { cwd: join(root, 'app/layers/blog'), config: { rootDir: join(root, 'app/layers/blog') }, meta: { name: 'blog' } }
  const app = { cwd: join(root, 'app'), config: { rootDir: join(root, 'app') }, meta: { name: 'web' } }
  const layers = [app, blog, core]

  it('attributes files to the innermost layer, or to their package', () => {
    expect(layerOfFile(join(root, 'app/layers/blog/app/pages/x.vue'), layers)).toBe('blog')
    expect(layerOfFile(join(root, 'app/app/pages/x.vue'), layers)).toBe('web')
    expect(layerOfFile('/somewhere/node_modules/@nuxt/ui/dist/x.js', layers)).toBe('@nuxt/ui')
    expect(layerOfFile('/r/node_modules/.pnpm/@nuxt+icon@2/node_modules/@nuxt/icon/dist/api.js', layers)).toBe('@nuxt/icon')
    expect(layerOfFile('/r/node_modules/.pnpm/h3@1/node_modules/h3/dist/x.js', layers)).toBe('h3')
    expect(layerOfFile('/elsewhere/x.js', layers)).toBe('')
  })

  it('flattens nested pages into full paths', () => {
    const pages = flattenPages([
      { path: '/blog', file: join(root, 'app/layers/blog/app/pages/blog.vue'), children: [{ path: ':slug', file: join(root, 'app/layers/blog/app/pages/blog/[slug].vue') }, { path: '', file: join(root, 'app/layers/blog/app/pages/blog/index.vue') }] },
      { path: '/no-file' },
      { path: '/admin/:model()/:id()', file: join(root, 'core/app/pages/admin/[model]/[id]/index.vue') },
      { path: '/docs/:path(.*)*', file: '/r/node_modules/@acme/docs/pages/[...path].vue' },
    ], join(root, 'app'), layers)
    expect(pages).toEqual([
      { path: '/blog', file: 'layers/blog/app/pages/blog.vue', layer: 'blog' },
      { path: '/blog/:slug', file: 'layers/blog/app/pages/blog/[slug].vue', layer: 'blog' },
      { path: '/blog', file: 'layers/blog/app/pages/blog/index.vue', layer: 'blog' },
      { path: '/admin/:model/:id', file: '../core/app/pages/admin/[model]/[id]/index.vue', layer: 'core' },
      { path: '/docs/:path*', file: '@acme/docs/pages/[...path].vue', layer: '@acme/docs' },
    ])
  })

  it('lists route files from every layer and module handlers not already served by a file', () => {
    write('core/server/api/_knit/health.get.ts')
    write('app/layers/blog/server/api/blog/posts/[id].patch.ts')
    write('app/server/routes/feed.xml.ts')
    const manifest = buildDevRoutesManifest({
      pages: [],
      layers,
      rootDir: join(root, 'app'),
      handlers: [
        { route: '/api/r/**', handler: join(root, 'core/server/handlers/resources.ts') },
        { route: '/api/_knit/health', method: 'get', handler: join(root, 'core/x.ts') },
        { middleware: true, handler: join(root, 'core/server/handlers/mw.ts') },
        { handler: join(root, 'core/no-route.ts') },
        { route: '/_icons/:name', handler: '/r/node_modules/.pnpm/@nuxt+icon@2/node_modules/@nuxt/icon/dist/api' },
        { route: '/__nuxt_island/**', handler: '#internal/nuxt/island-renderer.mjs' },
      ],
    })
    expect(manifest.handlers).toEqual([
      { method: 'PATCH', path: '/api/blog/posts/:id', file: 'layers/blog/server/api/blog/posts/[id].patch.ts', layer: 'blog', source: 'file' },
      { method: 'GET', path: '/api/_knit/health', file: '../core/server/api/_knit/health.get.ts', layer: 'core', source: 'file' },
      { method: 'ANY', path: '/feed.xml', file: 'server/routes/feed.xml.ts', layer: 'web', source: 'file' },
      { method: 'ANY', path: '/api/r/**', file: '../core/server/handlers/resources.ts', layer: 'core', source: 'module' },
      { method: 'ANY', path: '/_icons/:name', file: '@nuxt/icon/dist/api', layer: '@nuxt/icon', source: 'module' },
      { method: 'ANY', path: '/__nuxt_island/**', file: '#internal/nuxt/island-renderer.mjs', layer: '', source: 'module' },
    ])
    // Plain JavaScript (no type syntax), as generated barrels must be.
    expect(renderDevRoutesModule(manifest)).toMatch(/^\/\/ Generated[^\n]*\nexport const devRoutes = \{/)
  })
})

describe('RealtimeBroker.subscriberCounts', () => {
  it('counts local subscriptions per channel and forgets channels nobody listens to', () => {
    const broker = new RealtimeBroker(new MemoryBackend(), { ...DEFAULT_REALTIME_SETTINGS, history: 0 })
    const a = broker.subscribe('comments:post:1', () => {})
    const b = broker.subscribe('comments:post:1', () => {})
    broker.subscribe('inbox:u1', () => {})
    expect(broker.subscriberCounts()).toEqual(new Map([['comments:post:1', 2], ['inbox:u1', 1]]))
    a()
    b()
    expect(broker.subscriberCounts()).toEqual(new Map([['inbox:u1', 1]]))
  })
})
