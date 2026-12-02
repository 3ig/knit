/**
 * End-to-end: admin extension points over HTTP, with the example blog's registrations: custom pages
 * in `GET /api/_admin` (filtered by permission), dashboard cards and their data endpoint, and
 * computed list columns.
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
})
