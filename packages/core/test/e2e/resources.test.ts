/**
 * End-to-end: public resources (`defineResource`) over HTTP, using the example blog's
 * `comments` and `posts` resources: permissions, scope, hooks, 422s, `_schema`, OpenAPI, CSRF;
 * and a `defineEndpoint()` route (`POST /api/blog/word-count`).
 */
import { randomBytes } from 'node:crypto'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { setup, url } from '@nuxt/test-utils/e2e'
import { beforeAll, describe, expect, it } from 'vitest'
import { createTestClient, type TestClient } from '../../testing'
import type { ResourceCursorPage, ResourcePage, ResourceSchema } from '../../shared/resources'

Object.assign(process.env, {
  NUXT_KNIT_DATA_DIR: 'memory://',
  NUXT_KNIT_AUTO_MIGRATE: 'always',
  NUXT_KNIT_ALLOW_SETUP: 'always',
  NUXT_BETTER_AUTH_SECRET: randomBytes(32).toString('base64'),
  NUXT_KNIT_STORAGE_DIR: mkdtempSync(join(tmpdir(), 'knit-e2e-uploads-')),
})

await setup({
  rootDir: fileURLToPath(new URL('../../../../apps/web', import.meta.url)),
  server: true,
  browser: false,
})

interface Comment {
  id: number
  postId: number
  authorId: string
  author: { id: string, name: string }
  body: string
  approved: boolean
}
interface ErrorBody {
  data: { issues: { path: string, message: string }[] }
}

describe('public resources (/api/r)', () => {
  let admin: TestClient
  let anon: TestClient
  let ann: TestClient
  let bob: TestClient
  let postId: number
  let draftId: number
  let annId: string

  beforeAll(async () => {
    admin = createTestClient(url('/'))
    anon = createTestClient(url('/'))
    ann = createTestClient(url('/'))
    bob = createTestClient(url('/'))
    expect((await admin.post('/api/_knit/setup', { name: 'Ada', email: 'ada@example.com', password: 'correct-horse-battery' })).status).toBe(201)
    await admin.signIn('ada@example.com', 'correct-horse-battery')
    postId = (await admin.post<{ id: number }>('/api/_admin/blog_post', { title: 'Open post', slug: 'open-post', body: 'Hi', published: true })).data.id
    draftId = (await admin.post<{ id: number }>('/api/_admin/blog_post', { title: 'Draft post', slug: 'draft-post' })).data.id
    const signup = await ann.post<{ user: { id: string } }>('/api/auth/sign-up/email', { name: 'Ann', email: 'ann@example.com', password: 'ann-password-12' })
    annId = signup.data.user.id
    expect((await bob.post('/api/auth/sign-up/email', { name: 'Bob', email: 'bob@example.com', password: 'bob-password-12' })).status).toBe(200)
  })

  it('serves an index of resources', async () => {
    const res = await anon.get<{ resources: { slug: string }[], openapi: string }>('/api/r')
    expect(res.status).toBe(200)
    expect(res.data.resources.map(r => r.slug)).toEqual(expect.arrayContaining(['comments', 'posts']))
    expect(res.data.openapi).toBe('/api/r/openapi.json')
  })

  it('rejects anonymous creates with 401', async () => {
    expect((await anon.post('/api/r/comments', { postId, body: 'Anonymous' })).status).toBe(401)
  })

  it('sets the author from the session and ignores readonly fields', async () => {
    const res = await ann.post<Comment>('/api/r/comments', { postId, body: 'First!', authorId: 'someone-else', approved: true })
    expect(res.status).toBe(201)
    expect(res.data).toMatchObject({ authorId: annId, approved: false, author: { name: 'Ann' }, body: 'First!' })
  })

  it('returns 422 with data.issues for validation errors', async () => {
    const short = await ann.post<ErrorBody>('/api/r/comments', { postId, body: 'x' })
    expect(short.status).toBe(422)
    expect(short.data.data.issues).toEqual([{ path: 'body', message: 'Write at least 2 characters.' }])
    const missing = await ann.post<ErrorBody>('/api/r/comments', { body: 'No post' })
    expect(missing.status).toBe(422)
    expect(missing.data.data.issues.map(i => i.path)).toContain('postId')
    const draft = await ann.post<ErrorBody>('/api/r/comments', { postId: draftId, body: 'On a draft' })
    expect(draft.status).toBe(422)
    expect(draft.data.data.issues[0]?.path).toBe('postId')
  })

  it('shows anonymous visitors only approved comments; authors also see their own', async () => {
    const pending = await anon.get<ResourcePage<Comment>>(`/api/r/comments?postId=${postId}`)
    expect(pending.status).toBe(200)
    expect(pending.data.total).toBe(0)
    expect((await ann.get<ResourcePage<Comment>>(`/api/r/comments?postId=${postId}`)).data.items.map(c => c.body)).toEqual(['First!'])

    const [mine] = (await ann.get<ResourcePage<Comment>>('/api/r/comments')).data.items
    expect((await anon.get(`/api/r/comments/${mine!.id}`)).status).toBe(404)

    // Moderation through the admin's "Approve selected" action.
    const approve = await admin.post<{ message: string }>('/api/_admin/blog_comment/_actions/approve', { ids: [mine!.id] })
    expect(approve.status).toBe(200)
    expect(approve.data.message).toBe('Approved 1 comment')

    const visible = await anon.get<ResourcePage<Comment>>(`/api/r/comments?postId=${postId}`)
    expect(visible.data.items).toEqual([expect.objectContaining({ body: 'First!', approved: true, author: { id: annId, name: 'Ann' } })])
    expect((await anon.get(`/api/r/comments?postId=${draftId}`)).status).toBe(200)
  })

  it('forbids non-authors (403) and lets the author edit and delete', async () => {
    const [comment] = (await anon.get<ResourcePage<Comment>>(`/api/r/comments?postId=${postId}`)).data.items
    expect((await bob.patch(`/api/r/comments/${comment!.id}`, { body: 'Hijacked' })).status).toBe(403)
    expect((await anon.patch(`/api/r/comments/${comment!.id}`, { body: 'Hijacked' })).status).toBe(401)
    expect((await bob.delete(`/api/r/comments/${comment!.id}`)).status).toBe(403)

    const edited = await ann.patch<Comment>(`/api/r/comments/${comment!.id}`, { body: 'First! (edited)', approved: false })
    expect(edited.status).toBe(200)
    expect(edited.data).toMatchObject({ body: 'First! (edited)', approved: true })

    const invalid = await ann.patch<ErrorBody>(`/api/r/comments/${comment!.id}`, { body: '' })
    expect(invalid.status).toBe(422)
    expect(invalid.data.data.issues[0]?.path).toBe('body')

    const temp = await bob.post<Comment>('/api/r/comments', { postId, body: 'Delete me' })
    expect((await bob.delete(`/api/r/comments/${temp.data.id}`)).status).toBe(204)
    expect((await bob.get(`/api/r/comments/${temp.data.id}`)).status).toBe(404)
  })

  it('keeps writes on read-only resources denied by default', async () => {
    expect((await bob.post('/api/r/posts', { title: 'Mine', slug: 'mine' })).status).toBe(403)
    const list = await anon.get<ResourcePage<{ title: string }>>('/api/r/posts')
    expect(list.data.items.map(p => p.title)).toEqual(['Open post']) // drafts are outside the scope
  })

  it('serves _schema with widgets, permissions and FK choices', async () => {
    const anonSchema = await anon.get<ResourceSchema>('/api/r/comments/_schema')
    expect(anonSchema.status).toBe(200)
    expect(anonSchema.data.permissions).toEqual({ list: true, retrieve: true, create: false, update: false, delete: false })
    const body = anonSchema.data.fields.find(f => f.key === 'body')
    expect(body).toMatchObject({ widget: 'textarea', label: 'Comment', required: true, readonly: false })
    expect(anonSchema.data.fields.find(f => f.key === 'approved')).toMatchObject({ widget: 'boolean', readonly: true })
    expect(anonSchema.data.fields.find(f => f.key === 'postId')).toMatchObject({ widget: 'relation', choicesUrl: '/api/r/comments/_choices/postId' })

    expect((await ann.get<ResourceSchema>('/api/r/comments/_schema')).data.permissions.create).toBe(true)
    const choices = await anon.get<{ value: number, label: string }[]>('/api/r/comments/_choices/postId')
    expect(choices.data).toEqual([{ value: postId, label: 'Open post' }])
    expect((await anon.get('/api/r/comments/_choices/authorId')).status).toBe(404)
  })

  it('pages a list by cursor, with no total', async () => {
    for (const body of ['Cursor one', 'Cursor two', 'Cursor three']) expect((await ann.post('/api/r/comments', { postId, body })).status).toBe(201)
    const all = await ann.get<ResourcePage<Comment>>(`/api/r/comments?postId=${postId}&perPage=100`)
    expect(all.data.total).toBeGreaterThanOrEqual(3)
    const walked: number[] = []
    let cursor: string | null = ''
    while (cursor !== null) {
      const page: { status: number, data: ResourceCursorPage<Comment> } = await ann.get<ResourceCursorPage<Comment>>(`/api/r/comments?postId=${postId}&perPage=2&cursor=${encodeURIComponent(cursor)}`)
      expect(page.status).toBe(200)
      expect(page.data).not.toHaveProperty('total')
      expect(page.data.items.length).toBeLessThanOrEqual(2)
      walked.push(...page.data.items.map(c => c.id))
      cursor = page.data.next
    }
    expect(walked).toEqual(all.data.items.map(c => c.id))
    const bad = await ann.get<{ statusMessage?: string }>('/api/r/comments?cursor=not-a-cursor')
    expect(bad.status).toBe(400)
  })

  it('serves a valid OpenAPI 3.1 document and the docs page', async () => {
    const res = await anon.get<{
      openapi: string
      paths: Record<string, Record<string, { operationId?: string, responses?: Record<string, unknown> }>>
      components: { schemas: Record<string, { type?: string, properties?: Record<string, unknown> }> }
    }>('/api/r/openapi.json')
    expect(res.status).toBe(200)
    expect(res.data.openapi).toBe('3.1.0')
    expect(res.data.paths['/api/r/comments']?.post?.operationId).toBe('commentsCreate')
    expect(Object.keys(res.data.paths['/api/r/comments/{id}'] ?? {})).toEqual(expect.arrayContaining(['get', 'patch', 'delete']))
    expect(Object.keys(res.data.components.schemas.CommentCreate?.properties ?? {}).sort()).toEqual(['body', 'postId'])
    expect(res.data.components.schemas.CommentCursorPage?.properties).toHaveProperty('next')
    // Every $ref resolves.
    const refs = JSON.stringify(res.data).match(/"#\/components\/[^"]+"/g) ?? []
    for (const ref of new Set(refs)) {
      const [, , section, name] = ref.slice(1, -1).split('/')
      expect((res.data.components as Record<string, Record<string, unknown>>)[section!]?.[name!], ref).toBeDefined()
    }
    const docs = await fetch(url('/api/r/docs'))
    expect(docs.headers.get('content-type')).toContain('text/html')
    const html = await docs.text()
    expect(html).toContain('/api/r/comments')
    // defineEndpoint() routes are listed too, with their permission.
    expect(html).toMatch(/<code>\/api\/blog\/word-count<\/code>[\s\S]*?<code>authenticated<\/code>/)
  })

  it('serves defineEndpoint() routes with their permission, validation and OpenAPI entry', async () => {
    const signedOut = await anon.post('/api/blog/word-count', { postId })
    expect(signedOut.status).toBe(401)
    const invalid = await ann.post<ErrorBody>('/api/blog/word-count', { postId: 'many' })
    expect(invalid.status).toBe(422)
    expect(invalid.data.data.issues.map(i => i.path)).toEqual(['postId'])
    const counted = await ann.post<Record<string, unknown>>('/api/blog/word-count', { postId: String(postId) })
    expect(counted.status).toBe(200)
    // The response schema drops the task's other fields (name, attempts, error, runAt).
    expect(Object.keys(counted.data).sort()).toEqual(['id', 'result', 'status'])
    expect(counted.data['result']).toMatchObject({ postId, title: 'Open post', words: 1 })

    const doc = await anon.get<{ paths: Record<string, Record<string, Record<string, unknown>>>, tags: { name: string }[] }>('/api/r/openapi.json')
    const op = doc.data.paths['/api/blog/word-count']?.['post']
    expect(op).toMatchObject({ 'x-knit-permission': 'authenticated', 'summary': 'Count the words in a post', 'tags': ['Blog'] })
    expect(Object.keys(op?.['responses'] as object).sort()).toEqual(['200', '401', '403', '422', '429'])
    expect(doc.data.tags.map(t => t.name)).toContain('Blog')
  })

  it('rejects cross-site writes (CSRF guard) and unknown resources', async () => {
    const res = await fetch(url('/api/r/comments'), {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'origin': 'https://evil.example', 'sec-fetch-site': 'cross-site', 'cookie': ann.cookies },
      body: JSON.stringify({ postId, body: 'Forged' }),
    })
    expect(res.status).toBe(403)
    expect((await anon.get('/api/r/nope')).status).toBe(404)
    expect((await anon.put(`/api/r/comments/1`, {})).status).toBe(405)
  })
})
