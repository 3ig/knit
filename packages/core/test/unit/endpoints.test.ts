/**
 * `defineEndpoint()`: permission, input validation and response parsing (pure, through
 * `runEndpoint`), the OpenAPI operations, and discovery of endpoint files.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'pathe'
import { afterAll, afterEach, describe, expect, expectTypeOf, it } from 'vitest'
import { NO_ACCESS, type AuthAccess } from '../../shared/auth'
import { getErrorCode } from '../../shared/errors'
import type { AuthSession } from '../../server/lib/auth'
import type { ModelDatabase } from '../../server/lib/models'
import {
  clearEndpoints,
  defineEndpoint,
  endpointOf,
  getEndpoints,
  openApiPath,
  registerEndpointModules,
  runEndpoint,
  z,
  type EndpointRequest,
  type EndpointRoute,
} from '../../server/lib/endpoints'
import { buildOpenApiDocument } from '../../server/lib/resources'
import { checkCsrf } from '../../server/lib/security'
import { renderResourceDocs } from '../../server/lib/resources/docs'
import { apiRoute, declaresEndpoint, discoverLayerEndpoints, renderEndpointsBarrel } from '../../kernel/endpoints'

function session(id: string, access: Partial<AuthAccess> = {}, banned = false): AuthSession {
  return {
    user: { id, name: id, email: `${id}@example.com`, banned },
    session: { id: `s-${id}`, userId: id },
    access: { ...NO_ACCESS, ...access },
  } as unknown as AuthSession
}

function request(overrides: Partial<EndpointRequest> = {}): EndpointRequest {
  return { event: { path: '/api/test', headers: new Headers() }, session: null, db: {} as ModelDatabase, ...overrides }
}

const publish = defineEndpoint({
  summary: 'Publish a post',
  permission: 'blog.change_post',
  params: z.object({ id: z.coerce.number().int().positive() }),
  query: z.object({ notify: z.coerce.boolean().default(false), mode: z.enum(['now', 'later']).optional() }),
  body: z.object({ title: z.string().min(1) }),
  response: z.object({ id: z.number(), title: z.string(), notify: z.boolean() }),
  handler: ({ params, query, body }) => ({ id: params.id, title: body.title, notify: query.notify, secret: 'leak' }),
})

describe('defineEndpoint', () => {
  it('requires a permission (KNIT_E1504)', () => {
    let error: unknown
    try {
      defineEndpoint({ handler: () => 1 } as unknown as Parameters<typeof defineEndpoint>[0])
    }
    catch (e) {
      error = e
    }
    expect(getErrorCode(error)).toBe('KNIT_E1504')
  })

  it('is an event handler carrying its definition', () => {
    expect(publish.__is_handler__).toBe(true)
    expect(endpointOf(publish)?.options.summary).toBe('Publish a post')
    expect(endpointOf(() => 1)).toBeUndefined()
    expect(endpointOf({ knitEndpoint: { kind: 'knit-endpoint' } })).toBeUndefined()
  })

  it('refuses to run outside the server (KNIT_E1505)', async () => {
    await expect(publish({ path: '/', headers: new Headers() })).rejects.toSatisfy(e => getErrorCode(e) === 'KNIT_E1505')
  })

  it('types the handler input and the response', () => {
    defineEndpoint({
      permission: 'public',
      body: z.object({ n: z.coerce.number() }),
      handler: ({ body, query, params }) => {
        expectTypeOf(body).toEqualTypeOf<{ n: number }>()
        expectTypeOf(query).toEqualTypeOf<Record<string, unknown>>()
        expectTypeOf(params).toEqualTypeOf<Record<string, string>>()
        return null
      },
    })
    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- only its type is checked
    const noBody = defineEndpoint({ permission: 'public', handler: ({ body }) => ({ ok: body === undefined }) })
    expectTypeOf<Awaited<ReturnType<typeof noBody>>>().toEqualTypeOf<{ ok: boolean }>()
    expectTypeOf<Awaited<ReturnType<typeof publish>>>().toEqualTypeOf<{ id: number, title: string, notify: boolean }>()
  })
})

describe('runEndpoint', () => {
  const valid = { params: { id: '7' }, query: { notify: 'true' }, body: () => ({ title: 'Hello' }) }

  it('checks the permission before reading input: 401 signed out, 403 without it', async () => {
    let read = false
    const body = () => {
      read = true
      return {}
    }
    await expect(runEndpoint(publish, request({ body }))).rejects.toMatchObject({ statusCode: 401 })
    await expect(runEndpoint(publish, request({ body, session: session('u1') }))).rejects.toMatchObject({ statusCode: 403 })
    expect(read).toBe(false)
  })

  it('treats a banned user as signed out', async () => {
    await expect(runEndpoint(publish, request({ ...valid, session: session('u1', { isSuperuser: true }, true) }))).rejects.toMatchObject({ statusCode: 401 })
  })

  it('parses the input and drops response keys the schema does not list', async () => {
    const result = await runEndpoint(publish, request({ ...valid, session: session('u1', { permissions: ['blog.change_post'] }) }))
    expect(result).toEqual({ id: 7, title: 'Hello', notify: true })
  })

  it('answers bad route parameters and query strings with 400 and issues', async () => {
    const editor = session('u1', { permissions: ['blog.change_post'] })
    await expect(runEndpoint(publish, request({ ...valid, session: editor, params: { id: 'abc' } })))
      .rejects.toMatchObject({ statusCode: 400, data: { issues: [{ path: 'id' }] } })
    await expect(runEndpoint(publish, request({ ...valid, session: editor, query: { mode: 'soon' } })))
      .rejects.toMatchObject({ statusCode: 400, data: { issues: [{ path: 'mode' }] } })
  })

  it('answers an invalid body with 422 and field issues', async () => {
    const error = await runEndpoint(publish, request({ ...valid, session: session('admin', { isSuperuser: true }), body: () => ({ title: '' }) })).catch((e: unknown) => e)
    expect(error).toMatchObject({ statusCode: 422, data: { issues: [{ path: 'title' }] } })
  })

  it('does not read the body without a body schema', async () => {
    let read = false
    const ping = defineEndpoint({ permission: 'public', handler: ({ body }) => ({ body }) })
    expect(await runEndpoint(ping, request({ body: () => { read = true } }))).toEqual({ body: undefined })
    expect(read).toBe(false)
  })

  it('fails loudly (500) when the handler breaks its response schema', async () => {
    const broken = defineEndpoint({
      permission: 'public',
      response: z.object({ n: z.number() }),
      handler: () => ({ n: 'one' }) as unknown as { n: number },
    })
    const error = await runEndpoint(broken, request()).catch((e: unknown) => e)
    expect(getErrorCode(error)).toBe('KNIT_E1506')
    expect((error as { statusCode?: number }).statusCode).toBeUndefined()
    expect(String(error)).toContain('n:')
  })

  it('evaluates functions and arrays (any of), and gives the handler the actor', async () => {
    const owner = defineEndpoint({
      permission: ['staff', ctx => ctx.user?.id === 'u1'],
      handler: ({ actor, can }) => ({ actor: actor.user?.id ?? null, canPublish: can('blog.change_post') }),
    })
    expect(await runEndpoint(owner, request({ session: session('u1') }))).toEqual({ actor: 'u1', canPublish: false })
    expect(await runEndpoint(owner, request({ session: session('s', { isStaff: true }) }))).toEqual({ actor: 's', canPublish: false })
    await expect(runEndpoint(owner, request({ session: session('u2') }))).rejects.toMatchObject({ statusCode: 403 })
  })
})

describe('CSRF check for endpoints', () => {
  const request = (path: string, headers: Record<string, string>, endpoint?: boolean) => ({
    method: 'POST',
    path,
    header: (name: string) => headers[name],
    requestOrigin: 'https://app.example.com',
    ...(endpoint === undefined ? {} : { endpoint }),
  })
  const crossSite = { 'cookie': 'session=1', 'origin': 'https://evil.example', 'sec-fetch-site': 'cross-site' }
  const options = { trustedOrigins: ['https://admin.example.com'], exempt: ['/hooks/'] }

  it('applies to an endpoint mounted outside /api/ (a file under server/routes/)', () => {
    expect(checkCsrf(request('/blog/publish', crossSite, true), options)).toMatchObject({ ok: false })
    expect(checkCsrf(request('/blog/publish', { cookie: 'session=1', origin: 'https://evil.example' }, true), options)).toMatchObject({ ok: false })
    // A page route or a plain handler outside /api/ is not checked, as before.
    expect(checkCsrf(request('/blog/publish', crossSite), options)).toEqual({ ok: true })
    expect(checkCsrf(request('/api/blog/publish', crossSite), options)).toMatchObject({ ok: false })
  })

  it('keeps the exemptions: safe methods, no cookie, same origin, trusted origins, exempt prefixes', () => {
    expect(checkCsrf({ ...request('/blog/publish', crossSite, true), method: 'GET' }, options)).toEqual({ ok: true })
    expect(checkCsrf(request('/blog/publish', { 'origin': 'https://evil.example', 'sec-fetch-site': 'cross-site' }, true), options)).toEqual({ ok: true })
    expect(checkCsrf(request('/blog/publish', { 'cookie': 'session=1', 'sec-fetch-site': 'same-origin' }, true), options)).toEqual({ ok: true })
    expect(checkCsrf(request('/blog/publish', { ...crossSite, origin: 'https://admin.example.com' }, true), options)).toEqual({ ok: true })
    expect(checkCsrf(request('/hooks/stripe', crossSite, true), options)).toEqual({ ok: true })
    expect(checkCsrf(request('/api/auth/sign-out', crossSite, true), options)).toEqual({ ok: true })
  })
})

describe('OpenAPI', () => {
  afterEach(() => clearEndpoints())

  const route = (method: string, path: string, handler: unknown): EndpointRoute => ({ method, path, definition: endpointOf(handler)! })

  it('documents parameters, body, response, permission and errors', () => {
    const doc = buildOpenApiDocument([], { prefix: '/api/r', endpoints: [route('POST', '/api/blog/posts/:id/publish', publish)] })
    const op = doc.paths['/api/blog/posts/{id}/publish']!['post'] as Record<string, unknown>
    expect(op).toMatchObject({
      'tags': ['Blog'],
      'operationId': 'postBlogPostsByIdPublish',
      'summary': 'Publish a post',
      'x-knit-permission': 'blog.change_post',
      'security': [{ cookieAuth: [] }],
      'requestBody': { required: true, content: { 'application/json': { schema: { type: 'object', required: ['title'] } } } },
    })
    expect(op['parameters']).toEqual([
      expect.objectContaining({ name: 'id', in: 'path', required: true }),
      expect.objectContaining({ name: 'notify', in: 'query', required: false }),
      expect.objectContaining({ name: 'mode', in: 'query', required: false, schema: { type: 'string', enum: ['now', 'later'] } }),
    ])
    const responses = op['responses'] as Record<string, unknown>
    expect(Object.keys(responses).sort()).toEqual(['200', '400', '401', '403', '422', '429'])
    expect(responses['200']).toMatchObject({ content: { 'application/json': { schema: { properties: { id: { type: 'number' } } } } } })
    expect(doc.tags.map(t => t.name)).toEqual(['Blog'])
  })

  it('documents public routes, files without a method, custom status, tags and ids', () => {
    const health = defineEndpoint({ permission: 'public', handler: () => ({ ok: true }) })
    const created = defineEndpoint({ permission: 'authenticated', status: 201, tags: ['Signups'], operationId: 'signUp', body: z.object({ email: z.email() }), handler: () => null })
    const doc = buildOpenApiDocument([], { prefix: '/api/r', endpoints: [route('ANY', '/api/health', health), route('ANY', '/api/signups', created)] })
    const get = doc.paths['/api/health']!['get'] as Record<string, unknown>
    expect(get).toMatchObject({ security: [{}, { cookieAuth: [] }], operationId: 'getHealth', tags: ['Health'] })
    expect(Object.keys(get['responses'] as object)).toEqual(['200', '429'])
    const post = doc.paths['/api/signups']!['post'] as Record<string, unknown>
    expect(post).toMatchObject({ operationId: 'signUp', tags: ['Signups'] })
    expect(Object.keys(post['responses'] as object).sort()).toEqual(['201', '401', '403', '422', '429'])
  })

  it('lists endpoints on the docs page, HEAD and OPTIONS included', () => {
    const probe = defineEndpoint({ permission: 'staff', summary: 'Check a file exists', handler: () => null })
    const doc = buildOpenApiDocument([], { prefix: '/api/r', endpoints: [route('POST', '/api/blog/posts/:id/publish', publish), route('HEAD', '/api/files/:id', probe)] })
    const html = renderResourceDocs(doc, '/api/r/openapi.json')
    expect(html).toMatch(/<h2>Blog<\/h2>[\s\S]*?POST<\/span>[\s\S]*?<code>\/api\/blog\/posts\/\{id\}\/publish<\/code>[\s\S]*?Query: <code>notify<\/code> <code>mode<\/code>[\s\S]*?Publish a post[\s\S]*?<code>blog\.change_post<\/code>/)
    expect(html).toMatch(/HEAD<\/span>[\s\S]*?<code>\/api\/files\/\{id\}<\/code>[\s\S]*?Check a file exists[\s\S]*?<code>staff<\/code>/)
    expect(renderResourceDocs(buildOpenApiDocument([], { prefix: '/api/r' }), '/api/r/openapi.json')).toContain('No resources or endpoints are registered.')
  })

  it('converts route placeholders', () => {
    expect(openApiPath('/api/files/:path*')).toBe('/api/files/{path}')
    expect(openApiPath('/api/a/:id/b/:slug?')).toBe('/api/a/{id}/b/{slug}')
  })

  it('registers only modules whose default export is an endpoint; a later file wins', () => {
    const other = defineEndpoint({ permission: 'staff', handler: () => 2 })
    registerEndpointModules([
      { method: 'GET', path: '/api/plain', module: { default: () => 1 } },
      { method: 'POST', path: '/api/x', module: { default: publish } },
      { method: 'POST', path: '/api/x', module: { default: other }, file: 'app/server/api/x.post.ts' },
    ])
    expect(getEndpoints().map(e => [e.method, e.path, e.file])).toEqual([['POST', '/api/x', 'app/server/api/x.post.ts']])
  })
})

describe('discovery', () => {
  const root = mkdtempSync(join(tmpdir(), 'knit-endpoints-'))
  afterAll(() => rmSync(root, { recursive: true, force: true }))

  const write = (path: string, content: string): void => {
    mkdirSync(join(root, path, '..'), { recursive: true })
    writeFileSync(join(root, path), content)
  }

  it('maps file names to routes', () => {
    expect(apiRoute('blog/posts/[id].patch.ts', '/api')).toEqual({ method: 'PATCH', path: '/api/blog/posts/:id' })
    expect(apiRoute('health.ts', '')).toEqual({ method: 'ANY', path: '/health' })
  })

  it('finds the route files that declare an endpoint, app last', () => {
    write('app/server/api/blog/[id].post.ts', 'export default defineEndpoint({ permission: \'public\', handler: () => 1 })\n')
    write('app/server/api/plain.get.ts', 'export default defineEventHandler(() => 1)\n')
    write('app/server/api/types.d.ts', 'declare const defineEndpoint: unknown // defineEndpoint(\n')
    write('blog/server/routes/feed.get.ts', 'export default defineEndpoint({ permission: \'public\', handler: () => 1 })\n')
    const layers = [{ cwd: join(root, 'app'), config: { name: 'app' } }, { cwd: join(root, 'blog'), config: { name: 'blog' } }]
    const found = discoverLayerEndpoints(layers)
    expect(found.map(e => [e.layer, e.method, e.route])).toEqual([['blog', 'GET', '/feed'], ['app', 'POST', '/api/blog/:id']])
    expect(declaresEndpoint(join(root, 'missing.ts'))).toBe(false)
    const barrel = renderEndpointsBarrel(found, root)
    expect(barrel).toContain('import * as e0 from')
    expect(barrel).toContain('{ method: "POST", path: "/api/blog/:id", file: "app/server/api/blog/[id].post.ts", module: e1 }')
  })
})
