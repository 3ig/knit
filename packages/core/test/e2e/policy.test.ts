/**
 * End-to-end: the example blog's row-level policies, as the admin and the APIs apply them over HTTP.
 * Posts: editors change and delete their own (`blog.change_any_post` lifts that). Comments: a scope
 * (moderators see every comment, others approved ones and their own), so rows outside it are absent
 * from lists, counts, exports and recent actions, and their pages are 404s.
 */
import { randomBytes } from 'node:crypto'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { setup, url } from '@nuxt/test-utils/e2e'
import { beforeAll, describe, expect, it } from 'vitest'
import { createTestClient, type TestClient } from '../../testing'

Object.assign(process.env, {
  NUXT_KNIT_DATA_DIR: 'memory://',
  NUXT_KNIT_AUTO_MIGRATE: 'always',
  NUXT_KNIT_ALLOW_SETUP: 'always',
  NUXT_BETTER_AUTH_SECRET: randomBytes(32).toString('base64'),
  // Several sign-ups and sign-ins from one address in a few seconds.
  NUXT_BETTER_AUTH_RATE_LIMIT: 'false',
  NUXT_KNIT_STORAGE_DIR: mkdtempSync(join(tmpdir(), 'knit-e2e-uploads-')),
})

await setup({
  rootDir: fileURLToPath(new URL('../../../../apps/web', import.meta.url)),
  server: true,
  browser: false,
})

const ADMIN = { name: 'Root', email: 'root@example.com', password: 'correct-horse-battery' }

describe('row-level policy (example blog posts)', () => {
  let admin: TestClient
  let ada: TestClient
  let bob: TestClient
  let chief: TestClient
  let adaPost: number

  /** A staff user in a group with `permissions`, signed in. */
  async function editor(name: string, email: string, permissions: string[]): Promise<TestClient> {
    const client = createTestClient(url('/'))
    expect((await client.post('/api/auth/sign-up/email', { name, email, password: 'editor-password-1' })).status).toBe(200)
    const [found] = (await admin.get<{ id: string }[]>(`/api/_knit/auth/users?q=${email}`)).data
    const perms = (await admin.get<{ id: number, perm: string }[]>('/api/_knit/auth/permissions')).data
    const group = await admin.post<{ id: number }>('/api/_knit/auth/groups', { name: `${name}'s group` })
    await admin.put(`/api/_knit/auth/groups/${group.data.id}`, { permissionIds: perms.filter(p => permissions.includes(p.perm)).map(p => p.id) })
    await admin.put(`/api/_knit/auth/users/${found!.id}`, { staff: true, groupIds: [group.data.id] })
    await client.signIn(email, 'editor-password-1')
    return client
  }

  /** The server's URL, read while the test context is available (it is cleared after each test). */
  let base = ''
  beforeAll(async () => {
    base = url('/')
    admin = createTestClient(url('/'))
    await admin.post('/api/_knit/setup', ADMIN)
    await admin.signIn(ADMIN.email, ADMIN.password)
    const editing = ['blog.view_post', 'blog.add_post', 'blog.change_post', 'blog.delete_post']
    ada = await editor('Ada', 'ada@example.com', editing)
    bob = await editor('Bob', 'bob@example.com', editing)
    chief = await editor('Chief', 'chief@example.com', [...editing, 'blog.change_any_post'])
  })

  it('makes the creator the author (assignOwner)', async () => {
    const created = await ada.post<{ id: number, authorId: string }>('/api/_admin/blog_post', { title: 'Ada writes', slug: 'ada-writes' })
    expect(created.status).toBe(201)
    adaPost = created.data.id
    const [found] = (await admin.get<{ id: string }[]>('/api/_knit/auth/users?q=ada@example.com')).data
    expect(created.data.authorId).toBe(found!.id)
  })

  it('lets another editor see the post, but not change or delete it (403), and says so per row', async () => {
    const list = await bob.get<{ items: { id: number }[], access?: Record<string, { change: boolean, delete: boolean }> }>('/api/_admin/blog_post')
    expect(list.data.items.some(p => p.id === adaPost)).toBe(true)
    expect(list.data.access?.[String(adaPost)]).toEqual({ change: false, delete: false })
    expect((await bob.get(`/api/_admin/blog_post/${adaPost}`)).status).toBe(200)
    const form = await bob.get<{ access?: { change: boolean } }>(`/api/_admin/blog_post/${adaPost}/_form`)
    expect(form.data.access?.change).toBe(false)

    expect((await bob.patch(`/api/_admin/blog_post/${adaPost}`, { title: 'Bob was here' })).status).toBe(403)
    expect((await bob.delete(`/api/_admin/blog_post/${adaPost}`)).status).toBe(403)
    expect((await bob.delete('/api/_admin/blog_post', { ids: [adaPost] })).status).toBe(403)
    expect((await bob.post(`/api/_admin/blog_post/_actions/publish`, { ids: [adaPost] })).status).toBe(403)
    expect((await admin.get<{ title: string }>(`/api/_admin/blog_post/${adaPost}`)).data.title).toBe('Ada writes')
  })

  it('lets the author, an editor-in-chief and a superuser change it', async () => {
    const list = await ada.get<{ access?: Record<string, { change: boolean }> }>('/api/_admin/blog_post')
    expect(list.data.access?.[String(adaPost)]?.change).toBe(true)
    expect((await ada.patch(`/api/_admin/blog_post/${adaPost}`, { title: 'Ada rewrites' })).status).toBe(200)
    expect((await chief.patch(`/api/_admin/blog_post/${adaPost}`, { title: 'Chief edits' })).status).toBe(200)
    expect((await admin.patch(`/api/_admin/blog_post/${adaPost}`, { title: 'Root edits' })).status).toBe(200)
  })

  it('applies the same policy to the posts API', async () => {
    expect((await bob.patch(`/api/r/posts/${adaPost}`, { title: 'Through the API' })).status).toBe(403)
    expect((await ada.patch(`/api/r/posts/${adaPost}`, { title: 'Ada through the API' })).status).toBe(200)
    expect((await bob.delete(`/api/r/posts/${adaPost}`)).status).toBe(403)
  })

  it('lets the author delete it', async () => {
    expect((await ada.delete(`/api/_admin/blog_post/${adaPost}`)).status).toBe(200)
  })

  describe('row-level scope (example blog comments)', () => {
    let admin: TestClient
    let vera: TestClient
    let moderator: TestClient
    let bob: TestClient
    let postId: number
    let approvedId: number
    let pendingId: number

    async function staff(name: string, email: string, permissions: string[]): Promise<TestClient> {
      const client = createTestClient(base)
      expect((await client.post('/api/auth/sign-up/email', { name, email, password: 'editor-password-1' })).status).toBe(200)
      const [found] = (await admin.get<{ id: string }[]>(`/api/_knit/auth/users?q=${email}`)).data
      const perms = (await admin.get<{ id: number, perm: string }[]>('/api/_knit/auth/permissions')).data
      const group = await admin.post<{ id: number }>('/api/_knit/auth/groups', { name: `${name}'s group` })
      await admin.put(`/api/_knit/auth/groups/${group.data.id}`, { permissionIds: perms.filter(p => permissions.includes(p.perm)).map(p => p.id) })
      await admin.put(`/api/_knit/auth/users/${found!.id}`, { staff: true, groupIds: [group.data.id] })
      await client.signIn(email, 'editor-password-1')
      return client
    }

    beforeAll(async () => {
      admin = createTestClient(base)
      await admin.signIn(ADMIN.email, ADMIN.password)
      vera = await staff('Vera', 'vera@example.com', ['blog.view_comment'])
      moderator = await staff('Mo', 'mo@example.com', ['blog.view_comment', 'blog.change_comment'])
      bob = createTestClient(base)
      await bob.signIn('bob@example.com', 'editor-password-1')
      const [bobUser] = (await admin.get<{ id: string }[]>('/api/_knit/auth/users?q=bob@example.com')).data
      postId = (await admin.post<{ id: number }>('/api/_admin/blog_post', { title: 'Open for comments', slug: 'open-for-comments', body: 'Say hi.', published: true })).data.id
      approvedId = (await admin.post<{ id: number }>('/api/_admin/blog_comment', { postId, authorId: bobUser!.id, body: 'An approved comment', approved: true })).data.id
      pendingId = (await admin.post<{ id: number }>('/api/_admin/blog_comment', { postId, authorId: bobUser!.id, body: 'A pending comment', approved: false })).data.id
    })

    it('leaves rows outside the scope out of the admin list, and makes their pages 404', async () => {
      const list = await vera.get<{ items: { id: number }[], total: number }>('/api/_admin/blog_comment')
      expect(list.data.items.map(c => c.id)).toEqual([approvedId])
      expect((await vera.get(`/api/_admin/blog_comment/${pendingId}`)).status).toBe(404)
      expect((await vera.get(`/api/_admin/blog_comment/${pendingId}/history`)).status).toBe(404)
      expect((await vera.get(`/api/_admin/blog_comment/${approvedId}/history`)).status).toBe(200)
      // A moderator sees both.
      expect((await moderator.get<{ items: { id: number }[] }>('/api/_admin/blog_comment')).data.items.map(c => c.id).sort()).toEqual([approvedId, pendingId].sort())
    })

    it('leaves them out of exports, dashboard counts and recent actions', async () => {
      const csv = await vera.get<string>('/api/_admin/blog_comment/_export?format=csv')
      expect(String(csv.data)).toContain('An approved comment')
      expect(String(csv.data)).not.toContain('A pending comment')

      type Dashboard = { groups: { models: { slug: string, count: number }[] }[] }
      const countOf = (d: Dashboard): number | undefined => d.groups.flatMap(g => g.models).find(m => m.slug === 'blog_comment')?.count
      expect(countOf((await vera.get<Dashboard>('/api/_admin')).data)).toBe(1)
      expect(countOf((await admin.get<Dashboard>('/api/_admin')).data)).toBe(2)

      type Log = { entries: { model: string, objectId: string }[] }
      const logged = async (client: TestClient): Promise<string[]> =>
        (await client.get<Log>('/api/_admin/_log?limit=50')).data.entries.filter(e => e.model === 'blog_comment').map(e => e.objectId)
      expect(await logged(vera)).toEqual([String(approvedId)])
      expect((await logged(admin)).sort()).toEqual([String(approvedId), String(pendingId)].sort())
    })

    it('applies the same scope to the comments API: visitors see approved comments, authors their own pending ones too', async () => {
      const visitor = createTestClient(base)
      type Page = { items: { id: number }[] }
      expect((await visitor.get<Page>(`/api/r/comments?postId=${postId}`)).data.items.map(c => c.id)).toEqual([approvedId])
      expect((await visitor.get(`/api/r/comments/${pendingId}`)).status).toBe(404)
      expect((await bob.get<Page>(`/api/r/comments?postId=${postId}`)).data.items.map(c => c.id).sort()).toEqual([approvedId, pendingId].sort())
      // Authors edit their own comment; another signed-in user may not (it isn't theirs, and pending ones are out of their scope).
      expect((await bob.patch(`/api/r/comments/${pendingId}`, { body: 'Edited by its author' })).status).toBe(200)
      expect((await vera.patch(`/api/r/comments/${approvedId}`, { body: 'Not mine' })).status).toBe(403)
      expect((await vera.patch(`/api/r/comments/${pendingId}`, { body: 'Not mine' })).status).toBe(404)
    })
  })
})
