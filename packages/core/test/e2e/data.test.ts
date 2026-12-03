/**
 * End-to-end: soft delete, change history and full-text search over HTTP, on the example blog's
 * posts (`softDelete`, `history` and a search vector in their meta): the admin's trash, restore and
 * "Delete permanently", the hard-delete permission, the merged history page, the resources hiding
 * trashed rows, and ranked `?q=` searches in the admin and the posts API.
 */
import { randomBytes } from 'node:crypto'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { setup, url } from '@nuxt/test-utils/e2e'
import { beforeAll, describe, expect, it } from 'vitest'
import { createTestClient, type TestClient } from '../../testing'
import type { AdminListResponse, AdminLogResponse, AdminModelMeta } from '../../shared/admin'
import type { ResourcePage } from '../../shared/resources'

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

interface Post { id: number, title: string, slug: string, deletedAt?: string | null }

describe('soft delete, history and search (example blog posts)', () => {
  let admin: TestClient
  let anon: TestClient
  let editor: TestClient
  /** The server's URL, read while the test context is available (it is cleared after each test). */
  let base = ''

  const create = async (title: string, slug: string, body = '', published = true): Promise<number> => {
    const res = await admin.post<{ id: number }>('/api/_admin/blog_post', { title, slug, body, published: published && Boolean(body) })
    expect(res.status).toBe(201)
    return res.data.id
  }
  const list = (query = '') => admin.get<AdminListResponse>(`/api/_admin/blog_post${query}`)

  beforeAll(async () => {
    base = url('/')
    admin = createTestClient(base)
    anon = createTestClient(base)
    editor = createTestClient(base)
    expect((await admin.post('/api/_knit/setup', { name: 'Root', email: 'root@example.com', password: 'correct-horse-battery' })).status).toBe(201)
    await admin.signIn('root@example.com', 'correct-horse-battery')
    // A staff editor who may change and delete any post, but not delete one for good.
    expect((await editor.post('/api/auth/sign-up/email', { name: 'Eve', email: 'eve@example.com', password: 'editor-password-1' })).status).toBe(200)
    const [eve] = (await admin.get<{ id: string }[]>('/api/_knit/auth/users?q=eve@example.com')).data
    const perms = (await admin.get<{ id: number, perm: string }[]>('/api/_knit/auth/permissions')).data
    expect(perms.map(p => p.perm)).toContain('blog.hard_delete_post')
    const wanted = ['blog.view_post', 'blog.change_post', 'blog.delete_post', 'blog.change_any_post']
    const group = await admin.post<{ id: number }>('/api/_knit/auth/groups', { name: 'Editors' })
    await admin.put(`/api/_knit/auth/groups/${group.data.id}`, { permissionIds: perms.filter(p => wanted.includes(p.perm)).map(p => p.id) })
    await admin.put(`/api/_knit/auth/users/${eve!.id}`, { staff: true, groupIds: [group.data.id] })
    await editor.signIn('eve@example.com', 'editor-password-1')
  })

  it('moves a deleted post to the trash: gone from the list and the API, listed with ?deleted=only', async () => {
    const id = await create('Trash me', 'trash-me', 'Body of a post for the trash.')
    expect((await anon.get<ResourcePage<Post>>('/api/r/posts')).data.items.map(p => p.id)).toContain(id)

    expect((await admin.delete(`/api/_admin/blog_post/${id}`)).status).toBe(200)
    expect((await list()).data.items.map(r => r['id'])).not.toContain(id)
    expect((await admin.get(`/api/_admin/blog_post/${id}`)).status).toBe(404)
    const trash = await list('?deleted=only')
    expect(trash.data.items.map(r => r['id'])).toEqual([id])
    expect(trash.data.items[0]!['deletedAt']).toBeTruthy()

    // The posts API never shows the trash: not in lists, and a 404 by id.
    expect((await anon.get<ResourcePage<Post>>('/api/r/posts')).data.items.map(p => p.id)).not.toContain(id)
    expect((await anon.get(`/api/r/posts/${id}`)).status).toBe(404)
    expect((await admin.get(`/api/r/posts/${id}`)).status).toBe(404)
    // Nor the blog's own pages.
    expect((await anon.get('/api/blog/posts/trash-me')).status).toBe(404)
  })

  it('restores from the trash through the admin', async () => {
    const id = await create('Bring me back', 'bring-me-back')
    await admin.delete(`/api/_admin/blog_post/${id}`)
    const restored = await admin.post<{ restored: number }>('/api/_admin/blog_post/_restore', { ids: [id] })
    expect(restored.status).toBe(200)
    expect(restored.data.restored).toBe(1)
    expect((await admin.get<Post>(`/api/_admin/blog_post/${id}`)).data.title).toBe('Bring me back')
    expect((await list('?deleted=only')).data.items.map(r => r['id'])).not.toContain(id)
    // A live post can't be restored.
    expect((await admin.post('/api/_admin/blog_post/_restore', { ids: [id] })).status).toBe(404)
  })

  it('"Delete permanently" needs the hard-delete permission and only takes rows in the trash', async () => {
    const id = await create('Gone for good', 'gone-for-good')
    // Not in the trash yet.
    expect((await admin.delete('/api/_admin/blog_post/_trash', { ids: [id] })).status).toBe(404)
    expect((await editor.delete(`/api/_admin/blog_post/${id}`)).status).toBe(200)
    expect((await editor.get<AdminModelMeta>('/api/_admin/blog_post/_meta')).data).toMatchObject({ softDelete: 'deletedAt', canHardDelete: false })
    expect((await admin.get<AdminModelMeta>('/api/_admin/blog_post/_meta')).data.canHardDelete).toBe(true)
    // The editor may restore (change) but not delete for good.
    expect((await editor.delete('/api/_admin/blog_post/_trash', { ids: [id] })).status).toBe(403)
    expect((await list('?deleted=only')).data.items.map(r => r['id'])).toContain(id)

    const purged = await admin.delete<{ deleted: number }>('/api/_admin/blog_post/_trash', { ids: [id] })
    expect(purged.status).toBe(200)
    expect(purged.data.deleted).toBe(1)
    expect((await list('?deleted=only')).data.items.map(r => r['id'])).not.toContain(id)

    // Deleting for good erases the field values the change history held: what is left says that the
    // post was deleted, by whom and when. Posts have no row-level scope, so staff still read it.
    for (const client of [admin, editor]) {
      const history = await client.get<AdminLogResponse>(`/api/_admin/blog_post/${id}/history`)
      expect(history.status).toBe(200)
      expect(history.data.entries.some(e => e.actionFlag === 'delete' && e.changeMessage?.permanent)).toBe(true)
      expect(history.data.entries.filter(e => e.changes && Object.keys(e.changes).length)).toEqual([])
    }
    const raw = await admin.get<AdminListResponse>(`/api/_admin/history?f.table=blog_post&f.objectId=${id}&q=${id}`)
    expect(raw.data.items.filter(r => r['table'] === 'blog_post' && r['objectId'] === String(id)).map(r => [r['action'], r['changes']])).toEqual([['delete', {}]])
  })

  it('the history of a deleted row is "not found" for staff whom a row-level policy limits to some rows', async () => {
    // A staff member who may view comments, but is no moderator: the comment policy's scope shows
    // them approved comments and their own.
    const viewer = createTestClient(base)
    expect((await viewer.post('/api/auth/sign-up/email', { name: 'Vic', email: 'vic@example.com', password: 'viewer-password-1' })).status).toBe(200)
    const [vic] = (await admin.get<{ id: string }[]>('/api/_knit/auth/users?q=vic@example.com')).data
    const [root] = (await admin.get<{ id: string }[]>('/api/_knit/auth/users?q=root@example.com')).data
    const perms = (await admin.get<{ id: number, perm: string }[]>('/api/_knit/auth/permissions')).data
    const group = await admin.post<{ id: number }>('/api/_knit/auth/groups', { name: 'Comment viewers' })
    await admin.put(`/api/_knit/auth/groups/${group.data.id}`, { permissionIds: perms.filter(p => p.perm === 'blog.view_comment').map(p => p.id) })
    await admin.put(`/api/_knit/auth/users/${vic!.id}`, { staff: true, groupIds: [group.data.id] })
    await viewer.signIn('vic@example.com', 'viewer-password-1')

    const postId = await create('Discussed', 'discussed', 'A post with a comment.')
    const pending = await admin.post<{ id: number }>('/api/_admin/blog_comment', { postId, authorId: root!.id, body: 'A pending remark, not for everyone', approved: false })
    expect(pending.status).toBe(201)
    const history = `/api/_admin/blog_comment/${pending.data.id}/history`
    // The viewer may open the comments admin, but this comment is outside their scope…
    expect((await viewer.get('/api/_admin/blog_comment')).status).toBe(200)
    expect((await viewer.get(history)).status).toBe(404)
    expect((await admin.delete(`/api/_admin/blog_comment/${pending.data.id}`)).status).toBe(200)
    // …and it stays out of reach once it is deleted: its history names it.
    const refused = await viewer.get(history)
    expect(refused.status).toBe(404)
    expect(JSON.stringify(refused.data)).not.toContain('pending remark')
    // A superuser still reads the history of a deleted row.
    const full = await admin.get<AdminLogResponse>(history)
    expect(full.status).toBe(200)
    expect(full.data.entries.some(e => e.actionFlag === 'delete')).toBe(true)
  })

  it('a write made while impersonating is recorded as the admin\'s', async () => {
    const id = await create('Edited for someone', 'edited-for-someone', 'The body.')
    const [eve] = (await admin.get<{ id: string }[]>('/api/_knit/auth/users?q=eve@example.com')).data
    const acting = createTestClient(base)
    await acting.signIn('root@example.com', 'correct-horse-battery')
    expect((await acting.post(`/api/_admin/users/${eve!.id}/_object_actions/impersonate`, { input: {} })).status).toBe(200)
    // The session is now Eve's (her permissions and policies apply).
    expect((await acting.get<{ user: { email: string } }>('/api/auth/get-session')).data.user.email).toBe('eve@example.com')
    expect((await acting.patch(`/api/r/posts/${id}`, { title: 'Edited while impersonating' })).status).toBe(200)

    const history = await admin.get<AdminLogResponse>(`/api/_admin/blog_post/${id}/history`)
    const viaApi = history.data.entries.find(e => e.source === 'history')!
    expect(viaApi.changes).toEqual({ title: ['Edited for someone', 'Edited while impersonating'] })
    expect(viaApi.userLabel).toBe('Root')
  })

  it('a non-soft-delete model has no trash', async () => {
    const category = await admin.post<{ id: number }>('/api/_admin/blog_category', { name: 'Temp', slug: 'temp' })
    expect((await admin.post('/api/_admin/blog_category/_restore', { ids: [category.data.id] })).status).toBe(404)
    expect((await admin.get<AdminModelMeta>('/api/_admin/blog_category/_meta')).data.softDelete).toBeNull()
  })

  it('history: admin writes get their field changes, writes elsewhere show as their own entries', async () => {
    const id = await create('Tracked', 'tracked', 'Version one of the body.')
    await admin.patch(`/api/_admin/blog_post/${id}`, { body: 'Version two of the body.' })
    // A write through the posts API (outside the admin).
    expect((await admin.patch(`/api/r/posts/${id}`, { title: 'Tracked via API' })).status).toBe(200)
    await admin.delete(`/api/_admin/blog_post/${id}`)
    await admin.post('/api/_admin/blog_post/_restore', { ids: [id] })

    const history = await admin.get<AdminLogResponse>(`/api/_admin/blog_post/${id}/history`)
    expect(history.status).toBe(200)
    const entries = history.data.entries
    const added = entries.find(e => e.actionFlag === 'add')!
    expect(added.changes?.['title']).toEqual([null, 'Tracked'])
    expect(added.source).toBeUndefined()
    const edited = entries.find(e => e.actionFlag === 'change' && e.changes?.['body'])!
    expect(edited.changes!['body']).toEqual(['Version one of the body.', 'Version two of the body.'])
    const viaApi = entries.find(e => e.source === 'history')!
    expect(viaApi.changes).toEqual({ title: ['Tracked', 'Tracked via API'] })
    expect(viaApi.userLabel).toBe('Root')
    expect(entries.find(e => e.actionFlag === 'delete')!.changeMessage).toMatchObject({ trashed: true })
    expect(entries.find(e => e.changeMessage?.restored)!.changes?.['deletedAt']?.[1]).toBeNull()

    // The history of a post in the trash stays readable.
    await admin.delete(`/api/_admin/blog_post/${id}`)
    expect((await admin.get<AdminLogResponse>(`/api/_admin/blog_post/${id}/history`)).data.entries.length).toBeGreaterThan(3)
    // The model history is registered read-only in the admin.
    const rows = await admin.get<AdminListResponse>(`/api/_admin/history?q=${id}`)
    expect(rows.status).toBe(200)
    expect(rows.data.items.some(r => r['table'] === 'blog_post')).toBe(true)
    // `count: false`: the history list counts nothing; one extra row says whether a next page exists.
    expect(rows.data.total).toBeNull()
    expect(rows.data.hasMore).toBe(false)
    const first = await admin.get<AdminListResponse>('/api/_admin/history?perPage=2')
    expect(first.data).toMatchObject({ total: null, hasMore: true, page: 1 })
    expect(first.data.items).toHaveLength(2)
    const second = await admin.get<AdminListResponse>('/api/_admin/history?perPage=2&page=2')
    expect(second.data.items[0]?.['id']).not.toBe(first.data.items[0]?.['id'])
    // The dashboard shows a count for it without counting within a scope.
    const index = await admin.get<{ groups: { models: { slug: string, count: number | null }[] }[] }>('/api/_admin')
    expect(index.data.groups.flatMap(g => g.models).find(m => m.slug === 'history')?.count).toBeGreaterThan(3)
    expect((await admin.post('/api/_admin/history', {})).status).toBe(403)
  })

  it('searches posts with the vector, best matches first, in the admin and the posts API', async () => {
    await create('Knitting with layers', 'knitting-layers', 'How apps are composed.')
    await create('Hosting notes', 'hosting-notes', 'We talk about layers once here.')
    await create('Gardening', 'gardening', 'Nothing about it.')

    const adminHits = await list('?q=layer')
    expect(adminHits.data.items.map(r => r['title'])).toEqual(['Knitting with layers', 'Hosting notes'])
    const sorted = await list('?q=layer&sort=title')
    expect(sorted.data.items.map(r => r['title'])).toEqual(['Hosting notes', 'Knitting with layers'])
    expect((await admin.get<AdminModelMeta>('/api/_admin/blog_post/_meta')).data.fullTextSearch).toBe(true)

    const apiHits = await anon.get<ResourcePage<Post>>('/api/r/posts?q=layers')
    expect(apiHits.status).toBe(200)
    expect(apiHits.data.items.map(p => p.title)).toEqual(['Knitting with layers', 'Hosting notes'])
  })
})
