import { describe, expect, it } from 'vitest'
import { resourceEndpoints, resourceSettings, selectSection, sharedResourceEndpoints, type ProjectDescription } from '../../src/describe'
import { formatRoutes, isRouteKind, selectRoutes } from '../../src/commands/routes'

const routes: ProjectDescription['routes'] = {
  pages: [{ path: '/blog/:slug', file: 'layers/blog/app/pages/blog/[slug].vue', layer: 'blog' }],
  api: [{ method: 'GET', path: '/api/blog/posts', file: 'layers/blog/server/api/blog/posts.get.ts', layer: 'blog' }],
  resources: [
    ...sharedResourceEndpoints('/api/r'),
    ...resourceEndpoints('/api/r', 'posts', { permissions: { list: 'public', create: 'blog.add_post' }, choices: true }),
  ],
}

describe('resource endpoints', () => {
  it('lists the REST endpoints of a resource with their methods', () => {
    const endpoints = resourceEndpoints('/api/r', 'posts')
    expect(endpoints.map(e => `${e.method} ${e.path}`)).toEqual([
      'GET /api/r/posts',
      'POST /api/r/posts',
      'GET /api/r/posts/:id',
      'PATCH /api/r/posts/:id',
      'DELETE /api/r/posts/:id',
      'GET /api/r/posts/_schema',
    ])
    expect(endpoints.map(e => e.action)).toEqual(['list', 'create', 'retrieve', 'update', 'delete', 'schema'])
    expect(endpoints.every(e => e.resource === 'posts')).toBe(true)
    expect(endpoints.some(e => 'permission' in e)).toBe(false)
  })

  it('adds permission rules and _choices when asked', () => {
    const endpoints = resourceEndpoints('/api/v1', 'comments', { permissions: { create: 'authenticated', delete: 'denied' }, choices: true })
    expect(endpoints.find(e => e.action === 'create')).toEqual({ method: 'POST', path: '/api/v1/comments', resource: 'comments', action: 'create', permission: 'authenticated' })
    expect(endpoints.find(e => e.action === 'delete')?.permission).toBe('denied')
    expect(endpoints.find(e => e.action === 'list')).not.toHaveProperty('permission')
    expect(endpoints.at(-1)).toEqual({ method: 'GET', path: '/api/v1/comments/_choices/:field', resource: 'comments', action: 'choices' })
  })

  it('lists the shared endpoints under the prefix', () => {
    expect(sharedResourceEndpoints('/api/v1').map(e => e.path)).toEqual(['/api/v1', '/api/v1/openapi.json', '/api/v1/docs'])
    expect(sharedResourceEndpoints('/api/v1', false).map(e => e.action)).toEqual(['index', 'openapi'])
  })
})

describe('resource settings', () => {
  const layer = (knitResources?: Record<string, unknown>) => ({ cwd: '/x', config: { rootDir: '/x', ...(knitResources ? { knitResources } : {}) } })
  type Loaded = Parameters<typeof resourceSettings>[0]
  const loaded = (layers: unknown[], runtimeConfig: Record<string, unknown> = {}): Loaded => ({ layers, runtimeConfig }) as Loaded

  it('defaults to /api/r with docs', () => {
    expect(resourceSettings(loaded([layer()]))).toEqual({ prefix: '/api/r', docs: true })
  })

  it('takes the first layer that sets a key (the app comes first) and normalises the prefix', () => {
    const settings = resourceSettings(loaded([
      layer({ prefix: 'api/v1/' }),
      layer({ prefix: '/api/other', title: 'Shop API', docs: false }),
    ]))
    expect(settings).toEqual({ prefix: '/api/v1', title: 'Shop API', docs: false })
  })
})

describe('route selection', () => {
  it('returns every kind, or one', () => {
    expect(Object.keys(selectRoutes(routes))).toEqual(['pages', 'api', 'resources'])
    expect(selectRoutes(routes, 'resources')).toEqual({ resources: routes.resources })
    expect(selectRoutes(routes, 'pages')).toEqual({ pages: routes.pages })
    expect(isRouteKind('api')).toBe(true)
    expect(isRouteKind('admin')).toBe(false)
  })

  it('formats routes for people', () => {
    const text = formatRoutes(routes)
    expect(text).toContain('Pages:\n  /blog/:slug  (layers/blog/app/pages/blog/[slug].vue)')
    expect(text).toContain('GET    /api/blog/posts  (layers/blog/server/api/blog/posts.get.ts)')
    expect(text).toContain('POST   /api/r/posts  (create: blog.add_post)')
    expect(text).toContain('GET    /api/r/openapi.json  (openapi)')
    expect(formatRoutes({ api: [] })).toBe('API:\n  (none)')
  })
})

describe('describe sections', () => {
  it('wraps one section, null when it is missing', () => {
    const description = { routes, warnings: ['w'] } as unknown as ProjectDescription
    expect(selectSection(description, 'routes')).toEqual({ routes })
    expect(selectSection(description, 'warnings')).toEqual({ warnings: ['w'] })
    expect(selectSection(description, 'migrations')).toEqual({ migrations: null })
  })
})
