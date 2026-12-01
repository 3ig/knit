import { describe, expect, it } from 'vitest'
import { apiRoute, describeProject, pageRoute } from '../../src/describe'

describe('route names', () => {
  it('maps page files to paths', () => {
    expect(pageRoute('index.vue')).toBe('/')
    expect(pageRoute('blog/[slug].vue')).toBe('/blog/:slug')
    expect(pageRoute('admin/[model]/[id]/index.vue')).toBe('/admin/:model/:id')
    expect(pageRoute('docs/[...path].vue')).toBe('/docs/:path*')
    expect(pageRoute('(marketing)/about.vue')).toBe('/about')
  })

  it('maps server files to methods and paths', () => {
    expect(apiRoute('blog/posts.get.ts', '/api')).toEqual({ method: 'GET', path: '/api/blog/posts' })
    expect(apiRoute('_admin/[model]/[id].delete.ts', '/api')).toEqual({ method: 'DELETE', path: '/api/_admin/:model/:id' })
    expect(apiRoute('_admin/index.get.ts', '/api')).toEqual({ method: 'GET', path: '/api/_admin' })
    expect(apiRoute('sitemap.xml.ts', '')).toEqual({ method: 'ANY', path: '/sitemap.xml' })
  })
})

describe('describeProject (this repository)', () => {
  it('describes models, relations, admin, resources, tasks and routes', async () => {
    const d = await describeProject({ migrations: false })
    expect(d.format).toBe(1)
    const post = d.models.find(m => m.table === 'blog_post')!
    expect(post).toMatchObject({ export: 'post', layer: 'example-blog', app: 'blog', model: 'post', admin: 'blog_post' })
    expect(post.permissions).toContain('blog.change_post')
    expect(post.columns.find(c => c.key === 'authorId')).toMatchObject({ column: 'author_id', references: 'auth_user.id' })
    expect(post.relations.map(r => r.name)).toEqual(expect.arrayContaining(['author', 'comments', 'tags']))
    expect(d.apps.find(a => a.layer === 'example-blog')?.labels).toEqual(['blog'])
    expect(d.resources.find(r => r.slug === 'comments')).toMatchObject({ url: '/api/r/comments', permissions: { list: 'public', create: 'authenticated' } })
    expect(d.tasks.map(t => t.name)).toContain('blog.stats')
    expect(d.channels.map(c => c.name)).toContain('comments:post:{id}')
    expect(d.routes.pages.map(p => p.path)).toContain('/blog/:slug')
    expect(d.routes.resources.map(r => `${r.method} ${r.path}`)).toEqual(expect.arrayContaining([
      'GET /api/r/openapi.json',
      'GET /api/r/docs',
      'GET /api/r/posts',
      'POST /api/r/posts',
      'PATCH /api/r/posts/:id',
      'DELETE /api/r/posts/:id',
      'GET /api/r/posts/_schema',
      'GET /api/r/comments/_choices/:field',
    ]))
    expect(d.routes.resources.find(r => r.resource === 'comments' && r.action === 'create')?.permission).toBe('authenticated')
    expect(d.commands.map(c => c.name)).toEqual(expect.arrayContaining(['routes', 'openapi']))
    expect(d.commands.map(c => c.name)).toEqual(expect.arrayContaining(['describe', 'mcp', 'migrate', 'removemigration']))
    expect(d.warnings).toEqual([])
  }, 60_000)
})
