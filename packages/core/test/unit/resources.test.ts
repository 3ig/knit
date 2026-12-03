/**
 * Public resources: permission resolution (pure) and scope/hooks/serialization against a real
 * database, using the example blog's `comments` and `posts` resources.
 */
import { eq } from 'drizzle-orm'
import { integer, pgTable, text } from 'drizzle-orm/pg-core'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import commentsResource from '../../../../layers/example-blog/server/resources/comments'
import postsResource from '../../../../layers/example-blog/server/resources/posts'
import { NO_ACCESS, type AuthAccess } from '../../shared/auth'
import type { ResourceAction, ResourceCursorPage, ResourcePage } from '../../shared/resources'
import { defineModelMeta, type ModelDatabase } from '../../server/lib/models'
import {
  allOf,
  buildOpenApiDocument,
  checkRule,
  clearResources,
  createResource,
  defineResource,
  describePermissions,
  isOwner,
  listResource,
  registerResource,
  resourceChoices,
  resourceDefaultProblems,
  resourceInfo,
  resourceSchema,
  retrieveResource,
  ruleFor,
  ruleIsDynamic,
  updateResource,
  deleteResource,
  type ResourceContext,
  type ResourceDefinition,
  type ResourceRule,
  type ResourceUser,
} from '../../server/lib/resources'
import { discoverLayerResources, normalizeResourcePrefix, renderResourcesBarrel } from '../../kernel/resources'
import { createTestDatabase, type TestDatabase } from '../../testing'
import { blogSchema, coreSchema, schema } from './fixtures'

interface Who {
  id?: string
  access?: Partial<AuthAccess>
}

function makeCtx(resource: ResourceDefinition, action: ResourceAction, who: Who = {}, db?: ModelDatabase): ResourceContext {
  const access: AuthAccess = { ...NO_ACCESS, ...who.access }
  const user = who.id ? ({ id: who.id, name: who.id, email: `${who.id}@example.com` } as ResourceUser) : null
  return {
    event: { path: '/api/r/test', headers: new Headers() },
    action,
    session: null,
    user,
    access,
    can: perm => Boolean(user) && (access.isSuperuser || access.permissions.includes(perm)),
    db: db ?? ({} as ModelDatabase),
    resource,
  }
}

describe('permission rules', () => {
  const resource = defineResource(blogSchema.comment, { slug: 'rules-test' }) as unknown as ResourceDefinition
  const anon = makeCtx(resource, 'list')
  const member = makeCtx(resource, 'list', { id: 'u1' })
  const staff = makeCtx(resource, 'list', { id: 'u2', access: { isStaff: true, permissions: ['blog.change_comment'] } })
  const root = makeCtx(resource, 'list', { id: 'u3', access: { isSuperuser: true, isStaff: true } })

  it.each([
    ['public', [true, true, true, true]],
    ['authenticated', [false, true, true, true]],
    ['staff', [false, false, true, true]],
    ['superuser', [false, false, false, true]],
    ['blog.change_comment', [false, false, true, true]],
    ['blog.delete_comment', [false, false, false, true]],
    ['nonsense', [false, false, false, false]],
  ] as const)('%s', async (rule, expected) => {
    const results = await Promise.all([anon, member, staff, root].map(ctx => checkRule(rule as ResourceRule, ctx)))
    expect(results).toEqual(expected)
  })

  it('denies null rules, treats arrays as "any of", allOf as "all of"', async () => {
    expect(await checkRule(null, root)).toBe(false)
    expect(await checkRule(['superuser', 'blog.change_comment'], staff)).toBe(true)
    expect(await checkRule(['superuser', 'blog.change_comment'], member)).toBe(false)
    expect(await checkRule(allOf('authenticated', 'staff'), staff)).toBe(true)
    expect(await checkRule(allOf('authenticated', 'staff'), member)).toBe(false)
    expect(await checkRule(async ctx => ctx.user?.id === 'u1', member)).toBe(true)
  })

  it('defaults reads to public and writes to deny', () => {
    expect(ruleFor({ resource }, 'list')).toBe('public')
    expect(ruleFor({ resource }, 'retrieve')).toBe('public')
    expect(ruleFor({ resource }, 'create')).toBeNull()
    expect(ruleFor({ resource }, 'update')).toBeNull()
    expect(ruleFor({ resource }, 'delete')).toBeNull()
  })

  it('isOwner needs a row and a matching user', async () => {
    const owner = isOwner<typeof blogSchema.comment>('authorId') as unknown as (ctx: ResourceContext) => boolean
    const row = { id: 1, postId: 1, authorId: 'u1', body: 'x', approved: true, createdAt: new Date(), updatedAt: new Date() }
    expect(owner(member)).toBe(false)
    expect(owner({ ...member, row } as ResourceContext)).toBe(true)
    expect(owner({ ...staff, row } as ResourceContext)).toBe(false)
    expect(owner({ ...anon, row } as ResourceContext)).toBe(false)
    expect(ruleIsDynamic([owner as ResourceRule, 'staff'])).toBe(true)
    expect(ruleIsDynamic(['staff', 'public'])).toBe(false)
  })

  it('describes per-action permissions for _schema (row-level rules count as possible)', async () => {
    const comments = commentsResource as unknown as ResourceDefinition
    expect(await describePermissions(makeCtx(comments, 'list'))).toEqual({ list: true, retrieve: true, create: false, update: false, delete: false })
    expect(await describePermissions(makeCtx(comments, 'list', { id: 'u1' }))).toEqual({ list: true, retrieve: true, create: true, update: true, delete: true })
  })
})

describe('resource fields and discovery', () => {
  it('limits fields, keeps the primary key and marks readonly ones', () => {
    const info = resourceInfo(commentsResource as unknown as ResourceDefinition)
    expect(info.visibleKeys).toEqual(['id', 'postId', 'authorId', 'body', 'approved', 'createdAt', 'updatedAt'])
    expect(info.writableKeys).toEqual(['postId', 'body'])
    expect(info.fields.find(f => f.key === 'body')?.label).toBe('Comment')
    expect(info.fields.find(f => f.key === 'approved')?.readonly).toBe(true)

    const narrow = resourceInfo(defineResource(blogSchema.post, { slug: 'narrow', fields: ['title'], exclude: ['id'] }) as unknown as ResourceDefinition)
    expect(narrow.visibleKeys).toEqual(['id', 'title'])
  })

  it('rejects reserved slugs and prefixes outside /api/', () => {
    expect(() => defineResource(blogSchema.post, { slug: 'openapi.json' })).toThrow(/Invalid resource slug/)
    expect(() => normalizeResourcePrefix('/r')).toThrow(/below \/api\//)
    expect(() => normalizeResourcePrefix('/api/_admin/x')).toThrow(/collides/)
    expect(normalizeResourcePrefix('api/v1/')).toBe('/api/v1')
  })

  it('discovers server/resources/*.ts in every layer, core first', () => {
    const found = discoverLayerResources([
      { cwd: '/nowhere/app', config: {} },
      { cwd: `${import.meta.dirname}/../../../../layers/example-blog`, config: { name: 'example-blog' } },
    ])
    expect(found.map(m => m.id)).toEqual(['example-blog/comments', 'example-blog/posts'])
    const barrel = renderResourcesBarrel(found)
    expect(barrel).toContain('export const resourceModules = {')
    expect(barrel).not.toMatch(/\bas const\b|: Record</)
  })
})

describe('resourceDefaultProblems', () => {
  const problems = (options: Record<string, unknown>) => resourceDefaultProblems({ slug: 'things', options } as never).map(p => p.message)

  it('reports reads left public by default and every column exposed', () => {
    expect(problems({})).toEqual([
      'Resource "things" is readable by everyone because it sets no rule for list and retrieve',
      'Resource "things" shows every column to everyone, including columns added later',
    ])
    expect(problems({ permissions: { list: 'public' }, fields: ['id'] })).toEqual(['Resource "things" is readable by everyone because it sets no rule for retrieve'])
  })

  it('is quiet when the resource says who reads it and what it shows', () => {
    expect(problems({ permissions: { list: 'public', retrieve: 'public' }, fields: ['id', 'name'] })).toEqual([])
    expect(problems({ permissions: { list: 'public', retrieve: 'public' }, exclude: ['secret'] })).toEqual([])
    // Not public: every column is the signed-in user's business, no warning.
    expect(problems({ permissions: { list: 'authenticated', retrieve: 'blog.view_post' } })).toEqual([])
  })
})

describe('resource defaults from the model meta', () => {
  it('uses the model search fields it shows, unless it sets its own', () => {
    const gadget = pgTable('shop_res_gadget', { id: integer('id').primaryKey(), name: text('name').notNull(), note: text('note') })
    defineModelMeta(gadget, { verboseName: 'gizmo', ordering: ['name'], searchFields: ['name', 'note'] })
    const info = (options: { slug: string, exclude?: 'note'[], searchFields?: ('name' | 'note')[] }) => resourceInfo(defineResource(gadget, options) as unknown as ResourceDefinition)
    const shown = info({ slug: 'gadgets-shown', exclude: ['note'] })
    expect(shown.label).toBe('Gizmo')
    expect(shown.ordering).toEqual(['name'])
    expect(shown.searchFields).toEqual(['name'])
    expect(info({ slug: 'gadgets-off', searchFields: [] }).searchFields).toEqual([])
    expect(info({ slug: 'gadgets-own', searchFields: ['note'] }).searchFields).toEqual(['note'])
  })
})

describe('resource operations (scope, hooks, serialize)', () => {
  let t: TestDatabase<typeof schema>
  const comments = commentsResource as unknown as ResourceDefinition
  const posts = postsResource as unknown as ResourceDefinition
  let postId: number
  let draftId: number

  const ctx = (resource: ResourceDefinition, action: ResourceAction, who: Who = {}): ResourceContext =>
    makeCtx(resource, action, who, t.db as unknown as ModelDatabase)

  beforeAll(async () => {
    t = await createTestDatabase({ schema })
    clearResources()
    registerResource(comments)
    registerResource(posts)
  })
  afterAll(async () => {
    clearResources()
    await t.close()
  })
  beforeEach(async () => {
    await t.reset()
    await t.db.insert(coreSchema.user).values([
      { id: 'ann', name: 'Ann', email: 'ann@example.com' },
      { id: 'bob', name: 'Bob', email: 'bob@example.com' },
    ])
    const [published, draft] = await t.db.insert(blogSchema.post).values([
      { title: 'Hello', slug: 'hello', body: 'Hi', published: true },
      { title: 'Draft', slug: 'draft' },
    ]).returning()
    postId = published!.id
    draftId = draft!.id
    await t.db.insert(blogSchema.comment).values([
      { postId, authorId: 'ann', body: 'Approved by mods', approved: true },
      { postId, authorId: 'ann', body: 'Ann pending' },
      { postId, authorId: 'bob', body: 'Bob pending' },
    ])
  })

  it('scopes lists: anonymous → approved, authors → approved + own, moderators → all', async () => {
    const bodies = async (who: Who): Promise<string[]> =>
      (await listResource(ctx(comments, 'list', who), { postId: String(postId) })).items.map(i => String(i.body))
    expect(await bodies({})).toEqual(['Approved by mods'])
    expect(await bodies({ id: 'ann' })).toEqual(['Approved by mods', 'Ann pending'])
    expect(await bodies({ id: 'mod', access: { isStaff: true, permissions: ['blog.change_comment'] } })).toHaveLength(3)
  })

  it('serializes with prefetched authors and paginates', async () => {
    const page = await listResource(ctx(comments, 'list', { id: 'ann' }), { perPage: '1', page: '2' })
    expect(page).toMatchObject({ total: 2, page: 2, perPage: 1, pages: 2 })
    expect(page.items[0]).toMatchObject({ body: 'Ann pending', author: { id: 'ann', name: 'Ann' } })
    await expect(listResource(ctx(comments, 'list'), { sort: 'nope' })).rejects.toMatchObject({ statusCode: 400 })
  })

  it('pages by cursor without counting, in the same order as numbered pages', async () => {
    const mod = { id: 'mod', access: { isStaff: true, permissions: ['blog.change_comment'] } }
    const numbered = await listResource(ctx(comments, 'list', mod), { perPage: '10' }) as ResourcePage<{ body: string }>
    const count = vi.spyOn(t.db, '$count')
    const bodies: string[] = []
    let cursor = ''
    for (let i = 0; i < 5; i++) {
      const page = await listResource(ctx(comments, 'list', mod), { perPage: '2', cursor }) as ResourceCursorPage<{ body: string }>
      expect(page).not.toHaveProperty('total')
      expect(page.perPage).toBe(2)
      bodies.push(...page.items.map(c => c.body))
      if (!page.next) break
      cursor = page.next
    }
    expect(bodies).toEqual(numbered.items.map(c => c.body))
    expect(bodies).toHaveLength(3)
    expect(count).not.toHaveBeenCalled()
    count.mockRestore()

    // The scope still applies: an anonymous caller pages through approved comments only.
    const anonymous = await listResource(ctx(comments, 'list'), { cursor: '' }) as ResourceCursorPage<{ body: string }>
    expect(anonymous.items.map(c => c.body)).toEqual(['Approved by mods'])
    expect(anonymous.next).toBeNull()
  })

  it('refuses a bad cursor, a cursor with a page, and a page on a cursor-only resource', async () => {
    await expect(listResource(ctx(comments, 'list'), { cursor: 'nope' })).rejects.toMatchObject({ statusCode: 400 })
    await expect(listResource(ctx(comments, 'list'), { cursor: '', page: '2' })).rejects.toMatchObject({ statusCode: 400 })
    await expect(listResource(ctx(comments, 'list'), { cursor: '', sort: 'nope' })).rejects.toMatchObject({ statusCode: 400 })

    const feed = defineResource(blogSchema.comment, { slug: 'comment-feed', pagination: 'cursor', perPage: 1, permissions: { list: 'public', retrieve: 'public' }, fields: ['id', 'body'] }) as unknown as ResourceDefinition
    await expect(listResource(ctx(feed, 'list'), { page: '1' })).rejects.toMatchObject({ statusCode: 400, message: expect.stringContaining('paged by cursor') })
    const first = await listResource(ctx(feed, 'list', { id: 'mod', access: { isStaff: true, permissions: ['blog.change_comment'] } }), {}) as ResourceCursorPage
    expect(first).toMatchObject({ perPage: 1, next: expect.any(String) })
    expect(first).not.toHaveProperty('total')
    expect(resourceInfo(feed).pagination).toBe('cursor')
    expect(resourceInfo(comments).pagination).toBe('page')
  })

  it('hides rows outside the scope (404) and checks row-level rules (403)', async () => {
    const [bobs] = await t.db.select().from(blogSchema.comment).where(eq(blogSchema.comment.authorId, 'bob'))
    await expect(retrieveResource(ctx(comments, 'retrieve'), String(bobs!.id))).rejects.toMatchObject({ statusCode: 404 })
    const [approved] = (await listResource(ctx(comments, 'list'), {})).items
    await expect(updateResource(ctx(comments, 'update', { id: 'bob' }), String(approved!.id), { body: 'Hijacked' })).rejects.toMatchObject({ statusCode: 403 })
    await expect(updateResource(ctx(comments, 'update'), String(approved!.id), { body: 'Hijacked' })).rejects.toMatchObject({ statusCode: 401 })
    const updated = await updateResource(ctx(comments, 'update', { id: 'ann' }), String(approved!.id), { body: 'Edited', postId: draftId, approved: false })
    expect(updated).toMatchObject({ body: 'Edited', postId, approved: true }) // postId stripped by beforeUpdate, approved readonly
    await expect(deleteResource(ctx(comments, 'delete', { id: 'bob' }), String(approved!.id))).rejects.toMatchObject({ statusCode: 403 })
    await deleteResource(ctx(comments, 'delete', { id: 'ann' }), String(approved!.id))
  })

  it('creates through useModel: author from the session, readonly fields ignored, validators run', async () => {
    await expect(createResource(ctx(comments, 'create'), { postId, body: 'Anon' })).rejects.toMatchObject({ statusCode: 401 })
    const created = await createResource(ctx(comments, 'create', { id: 'bob' }), { postId, body: '  Trimmed by a signal  ', approved: true, authorId: 'ann' })
    expect(created).toMatchObject({ authorId: 'bob', approved: false, body: 'Trimmed by a signal' })
    await expect(createResource(ctx(comments, 'create', { id: 'bob' }), { postId, body: 'x' }))
      .rejects.toMatchObject({ statusCode: 422, issues: [{ path: 'body', message: 'Write at least 2 characters.' }] })
    await expect(createResource(ctx(comments, 'create', { id: 'bob' }), { postId: draftId, body: 'On a draft' }))
      .rejects.toMatchObject({ statusCode: 422, issues: [{ path: 'postId', message: 'Comments are only open on published posts.' }] })
  })

  it('builds _schema and _choices through the target resource (its scope applies)', async () => {
    const schemaMeta = await resourceSchema(ctx(comments, 'list'), '/api/r')
    const postField = schemaMeta.fields.find(f => f.key === 'postId')
    expect(postField).toMatchObject({ widget: 'relation', choicesUrl: '/api/r/comments/_choices/postId', relation: { model: 'posts' } })
    expect(schemaMeta.fields.find(f => f.key === 'authorId')?.choicesUrl).toBeUndefined()
    const choices = await resourceChoices(ctx(comments, 'list'), 'postId', {})
    expect(choices).toEqual([{ value: postId, label: 'Hello' }]) // the draft is outside the posts scope
    await expect(resourceChoices(ctx(comments, 'list'), 'authorId', {})).rejects.toMatchObject({ statusCode: 404 })
  })

  it('generates an OpenAPI 3.1 document from the registered resources', () => {
    const doc = buildOpenApiDocument([comments, posts], { prefix: '/api/r' })
    expect(doc.openapi).toBe('3.1.0')
    expect(Object.keys(doc.paths)).toEqual(expect.arrayContaining(['/api/r/comments', '/api/r/comments/{id}', '/api/r/comments/_schema', '/api/r/comments/_choices/{field}', '/api/r/posts']))
    const create = doc.components.schemas.CommentCreate as { properties: Record<string, unknown>, required: string[] }
    expect(Object.keys(create.properties).sort()).toEqual(['body', 'postId'])
    expect(create.required).toEqual(expect.arrayContaining(['body', 'postId']))
    expect((doc.components.schemas.Post as { properties: Record<string, unknown> }).properties.cover).toEqual({ anyOf: [{ $ref: '#/components/schemas/StoredFile' }, { type: 'null' }] })
    expect((doc.paths['/api/r/comments'] as { post: { 'x-knit-permission': string } }).post['x-knit-permission']).toBe('authenticated')
  })
})
