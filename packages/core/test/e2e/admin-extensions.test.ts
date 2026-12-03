/**
 * End-to-end: admin extension points over HTTP, with the example blog's registrations: custom pages
 * in `GET /api/_admin` (filtered by permission) and the pages themselves, dashboard cards and their
 * data endpoint, and computed list columns. Also what the admin shows of *other* models on a model's
 * pages (relation labels, inline rows, selections), the trash's per-row access, and the organization
 * models while organizations are off.
 */
import { randomBytes } from 'node:crypto'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { setup, url } from '@nuxt/test-utils/e2e'
import { beforeAll, describe, expect, it } from 'vitest'
import type { AdminCardDataResponse, AdminIndexResponse, AdminListResponse } from '../../shared/admin'
import { createTestClient, type TestClient } from '../../testing'

Object.assign(process.env, {
  NUXT_KNIT_DATA_DIR: 'memory://',
  NUXT_KNIT_AUTO_MIGRATE: 'always',
  NUXT_KNIT_ALLOW_SETUP: 'always',
  NUXT_BETTER_AUTH_SECRET: randomBytes(32).toString('base64'),
  NUXT_BETTER_AUTH_RATE_LIMIT: 'false',
  NUXT_KNIT_STORAGE_DIR: mkdtempSync(join(tmpdir(), 'knit-e2e-uploads-')),
})

await setup({
  rootDir: fileURLToPath(new URL('../../../../apps/web', import.meta.url)),
  server: true,
  browser: false,
})

const ADMIN = { name: 'Root', email: 'root@example.com', password: 'correct-horse-battery' }

const pagesOf = (index: AdminIndexResponse): string[] => index.groups.flatMap(g => g.pages.map(p => p.path))
const cardsOf = (index: AdminIndexResponse): string[] => index.cards.map(c => c.name)

describe('admin extension points', () => {
  /** The server's URL, read while the test context is available (it is cleared after each test). */
  let base = ''
  let admin: TestClient
  let writer: TestClient
  let moderator: TestClient
  let postId: number

  /** A staff user in a group with `permissions`, signed in. */
  async function staff(name: string, email: string, permissions: string[]): Promise<TestClient> {
    const client = createTestClient(base)
    expect((await client.post('/api/auth/sign-up/email', { name, email, password: 'staff-password-1' })).status).toBe(200)
    const [found] = (await admin.get<{ id: string }[]>(`/api/_knit/auth/users?q=${email}`)).data
    const perms = (await admin.get<{ id: number, perm: string }[]>('/api/_knit/auth/permissions')).data
    const group = await admin.post<{ id: number }>('/api/_knit/auth/groups', { name: `${name}'s group` })
    await admin.put(`/api/_knit/auth/groups/${group.data.id}`, { permissionIds: perms.filter(p => permissions.includes(p.perm)).map(p => p.id) })
    await admin.put(`/api/_knit/auth/users/${found!.id}`, { staff: true, groupIds: [group.data.id] })
    await client.signIn(email, 'staff-password-1')
    return client
  }

  beforeAll(async () => {
    base = url('/')
    admin = createTestClient(base)
    await admin.post('/api/_knit/setup', ADMIN)
    await admin.signIn(ADMIN.email, ADMIN.password)
    writer = await staff('Wren', 'wren@example.com', ['blog.view_post', 'blog.view_comment'])
    moderator = await staff('Mo', 'mo@example.com', ['blog.view_comment', 'blog.change_comment'])

    const [root] = (await admin.get<{ id: string }[]>('/api/_knit/auth/users?q=root@example.com')).data
    const created = await admin.post<{ id: number }>('/api/_admin/blog_post', { title: 'Counted', slug: 'counted', body: 'Words.', published: true })
    expect(created.status, JSON.stringify(created.data)).toBe(201)
    postId = created.data.id
    for (const approved of [true, true, false]) {
      const res = await admin.post('/api/_admin/blog_comment', { postId, authorId: root!.id, body: `A comment (${approved})`, approved })
      expect(res.status, JSON.stringify(res.data)).toBe(201)
    }
  })

  it('lists custom pages in their groups, filtered by permission', async () => {
    const index = (await admin.get<AdminIndexResponse>('/api/_admin')).data
    expect(pagesOf(index)).toEqual(expect.arrayContaining(['auth', 'blog-insights']))
    const blog = index.groups.find(g => g.name === 'Blog')!
    expect(blog.pages).toEqual([{ path: 'blog-insights', to: '/admin/blog-insights', label: 'Insights', icon: 'i-lucide-chart-line' }])
    // Core's Permissions link is a registered page now, under Authentication.
    expect(index.groups.find(g => g.name === 'Authentication')!.pages.map(p => p.path)).toEqual(['auth'])

    // `blog.view_post` shows Insights; neither staff user has `auth.view_group`.
    expect(pagesOf((await writer.get<AdminIndexResponse>('/api/_admin')).data)).toEqual(['blog-insights'])
    expect(pagesOf((await moderator.get<AdminIndexResponse>('/api/_admin')).data)).toEqual([])
  })

  it('lists dashboard cards for users with their permission, and serves their data only to them', async () => {
    const index = (await admin.get<AdminIndexResponse>('/api/_admin')).data
    expect(index.cards.find(c => c.name === 'blog-stats')).toEqual({ name: 'blog-stats', component: { name: 'BlogStatsCard' }, title: 'Blog', size: 'md', hasData: true })
    expect(cardsOf((await writer.get<AdminIndexResponse>('/api/_admin')).data)).toEqual(['blog-stats'])
    expect(cardsOf((await moderator.get<AdminIndexResponse>('/api/_admin')).data)).toEqual([])

    const data = await writer.get<AdminCardDataResponse>('/api/_admin/_cards/blog-stats')
    expect(data.status).toBe(200)
    // The loader counts through `objects()`: the comments' scope hides the pending one from a non-moderator.
    expect(data.data.data).toEqual({ posts: 1, published: 1, comments: 2, pending: 0 })
    expect((await admin.get<AdminCardDataResponse>('/api/_admin/_cards/blog-stats')).data.data).toEqual({ posts: 1, published: 1, comments: 3, pending: 1 })

    expect((await moderator.get('/api/_admin/_cards/blog-stats')).status).toBe(403)
    expect((await admin.get('/api/_admin/_cards/no-such-card')).status).toBe(404)
    expect((await createTestClient(base).get('/api/_admin/_cards/blog-stats')).status).toBe(401)
  })

  it('returns computed list columns per row, as the signed-in user', async () => {
    const list = await admin.get<AdminListResponse>('/api/_admin/blog_post')
    expect(list.status).toBe(200)
    expect(list.data.computed[String(postId)]).toEqual({ comments: { approved: 2, pending: 1 } })
    // Computed through `objects()`, so the comments' row-level scope applies to each user.
    expect((await writer.get<AdminListResponse>('/api/_admin/blog_post')).data.computed[String(postId)]).toEqual({ comments: { approved: 2, pending: 0 } })

    const meta = await admin.get<{ listDisplay: string[], computedColumns: { name: string, label: string }[] }>('/api/_admin/blog_post/_meta')
    expect(meta.data.listDisplay).toContain('comments')
    expect(meta.data.computedColumns).toEqual([{ name: 'comments', label: 'Comments', component: { name: 'CommentsCell' } }])

    // The export keeps to stored fields.
    const csv = await admin.get<string>('/api/_admin/blog_post/_export?format=csv')
    expect(String(csv.data).split('\r\n')[0]).not.toContain('Comments')
  })

  it('protects the custom page\'s data like its link', async () => {
    expect((await writer.get('/api/blog/insights')).status).toBe(200)
    expect((await moderator.get('/api/blog/insights')).status).toBe(403)
  })

  it('refuses a registered page to users without its permission, with a 403', async () => {
    // Mo has no `blog.view_post` (Insights) and no `auth.view_group` (Permissions).
    expect((await moderator.get('/admin/blog-insights')).status).toBe(403)
    expect((await moderator.get('/admin/auth')).status).toBe(403)
    expect((await moderator.get('/admin/auth/groups')).status).toBe(403)
    expect((await writer.get('/admin/blog-insights')).status).toBe(200)
    expect((await admin.get('/admin/auth')).status).toBe(200)
    // Other admin pages are untouched.
    expect((await moderator.get('/admin')).status).toBe(200)
    expect((await moderator.get('/admin/blog_comment')).status).toBe(200)
    // The index tells the route middleware which registered pages are refused.
    expect((await moderator.get<AdminIndexResponse>('/api/_admin')).data.deniedPages).toEqual(expect.arrayContaining(['auth', 'blog-insights']))
    expect((await admin.get<AdminIndexResponse>('/api/_admin')).data.deniedPages).toBeUndefined()
  })

  it('labels related rows in a list only for users who may see them', async () => {
    const [root] = (await admin.get<{ id: string }[]>('/api/_knit/auth/users?q=root@example.com')).data
    // A superuser sees the author's display field (the email) and the post's title.
    const full = (await admin.get<AdminListResponse>('/api/_admin/blog_comment')).data
    expect(full.labels['authorId']).toEqual({ [root!.id]: 'root@example.com' })
    expect(full.labels['postId']).toEqual({ [String(postId)]: 'Counted' })

    // Wren may view comments and posts, not users: the author cell stays the raw id.
    const list = (await writer.get<AdminListResponse>('/api/_admin/blog_comment')).data
    expect(list.items.length).toBeGreaterThan(0)
    expect(list.items.every(item => item['authorId'] === root!.id)).toBe(true)
    expect(list.labels['authorId']).toBeUndefined()
    expect(JSON.stringify(list.labels)).not.toContain('root@example.com')
    expect(list.labels['postId']).toEqual({ [String(postId)]: 'Counted' })
    // Mo may view comments only: no post titles either.
    expect((await moderator.get<AdminListResponse>('/api/_admin/blog_comment')).data.labels).toEqual({})

    // A post in the trash is gone for labels, like everywhere else.
    expect((await admin.delete(`/api/_admin/blog_post/${postId}`)).status).toBe(200)
    expect((await writer.get<AdminListResponse>('/api/_admin/blog_comment')).data.labels['postId']).toBeUndefined()
    expect((await admin.post('/api/_admin/blog_post/_restore', { ids: [postId] })).status).toBe(200)
  })

  it('shows inline rows and selections on a form only for models the user may view', async () => {
    type Form = { inlines: Record<string, { title: string }[]>, manyToMany: Record<string, number[]> }
    const category = (await admin.post<{ id: number }>('/api/_admin/blog_category', { name: 'News', slug: 'news' })).data
    const tag = (await admin.post<{ id: number }>('/api/_admin/blog_tag', { name: 'fresh' })).data
    expect((await admin.patch(`/api/_admin/blog_post/${postId}`, { categoryId: category.id })).status).toBe(200)
    const postMeta = (await admin.get<{ manyToMany: { name: string }[] }>('/api/_admin/blog_post/_meta')).data
    const relation = postMeta.manyToMany[0]!.name
    expect((await admin.put(`/api/_admin/blog_post/${postId}/_related`, { manyToMany: { [relation]: [tag.id] } })).status).toBe(200)
    const inline = (await admin.get<{ inlines: { name: string }[] }>('/api/_admin/blog_category/_meta')).data.inlines[0]!.name

    // The category form lists its posts for someone who may view posts…
    const both = await staff('Cat', 'cat@example.com', ['blog.view_category', 'blog.change_category', 'blog.view_post', 'blog.change_post', 'blog.change_any_post'])
    expect((await both.get<Form>(`/api/_admin/blog_category/${category.id}/_form`)).data.inlines[inline]?.map(p => p.title)).toEqual(['Counted'])
    // …and leaves the inline out for someone who may not.
    const categoriesOnly = await staff('Kit', 'kit@example.com', ['blog.view_category', 'blog.change_category'])
    const form = (await categoriesOnly.get<Form>(`/api/_admin/blog_category/${category.id}/_form`)).data
    expect(form.inlines).toEqual({})
    expect(JSON.stringify(form)).not.toContain('Counted')

    // The post form's tags: Cat may not view tags, so the selection is left out, and saving the
    // form without it leaves the post's tags alone. Picking a tag is refused.
    const postForm = (await both.get<Form>(`/api/_admin/blog_post/${postId}/_form`)).data
    expect(postForm.manyToMany).toEqual({})
    expect((await both.post(`/api/_admin/blog_post/_validate_related?id=${postId}`, { manyToMany: {} })).status).toBe(204)
    expect((await both.put(`/api/_admin/blog_post/${postId}/_related`, { manyToMany: {} })).status).toBe(200)
    expect((await both.post(`/api/_admin/blog_post/_validate_related?id=${postId}`, { manyToMany: { [relation]: [tag.id] } })).status).toBe(204)
    const other = (await admin.post<{ id: number }>('/api/_admin/blog_tag', { name: 'other' })).data
    expect((await both.post(`/api/_admin/blog_post/_validate_related?id=${postId}`, { manyToMany: { [relation]: [tag.id, other.id] } })).status).toBe(403)
    expect((await both.put(`/api/_admin/blog_post/${postId}/_related`, { manyToMany: { [relation]: [other.id] } })).status).toBe(403)
    expect((await admin.get<Form>(`/api/_admin/blog_post/${postId}/_form`)).data.manyToMany[relation]).toEqual([tag.id])
  })

  it('tells the trash which rows the policy lets the user restore or delete for good', async () => {
    type Access = Record<string, { change: boolean, delete: boolean }>
    const editing = ['blog.view_post', 'blog.add_post', 'blog.change_post', 'blog.delete_post']
    const ed = await staff('Ed', 'ed@example.com', editing)
    const flo = await staff('Flo', 'flo@example.com', editing)
    const mine = (await ed.post<{ id: number }>('/api/_admin/blog_post', { title: 'Ed writes', slug: 'ed-writes' })).data
    expect((await ed.delete(`/api/_admin/blog_post/${mine.id}`)).status).toBe(200)

    // The blog's policy: editors change and delete their own posts. In the trash too.
    const own = (await ed.get<AdminListResponse & { access?: Access }>('/api/_admin/blog_post?deleted=only')).data
    expect(own.items.map(p => p['id'])).toEqual([mine.id])
    expect(own.access?.[String(mine.id)]).toEqual({ change: true, delete: true })
    const others = (await flo.get<AdminListResponse & { access?: Access }>('/api/_admin/blog_post?deleted=only')).data
    expect(others.access?.[String(mine.id)]).toEqual({ change: false, delete: false })
    // What the server would answer.
    expect((await flo.post('/api/_admin/blog_post/_restore', { ids: [mine.id] })).status).toBe(403)
  })

  it('serves no organization model while organizations are off', async () => {
    for (const slug of ['organizations', 'members', 'invitations']) {
      expect((await admin.get(`/api/_admin/${slug}`)).status, slug).toBe(404)
      expect((await admin.get(`/api/_admin/${slug}/_meta`)).status, slug).toBe(404)
      expect((await admin.get(`/api/_admin/${slug}/_choices`)).status, slug).toBe(404)
      expect((await admin.post(`/api/_admin/${slug}`, { name: 'Acme', slug: 'acme' })).status, slug).toBe(404)
      // Not a 403 either: for staff the model does not exist.
      expect((await writer.get(`/api/_admin/${slug}`)).status, slug).toBe(404)
      expect((await admin.get(`/admin/${slug}`)).status, slug).toBe(404)
    }
    const index = (await admin.get<AdminIndexResponse>('/api/_admin')).data
    expect(index.groups.flatMap(g => g.models.map(m => m.slug))).not.toEqual(expect.arrayContaining(['organizations']))
    expect((await admin.get('/api/_admin/users')).status).toBe(200)
  })
})
