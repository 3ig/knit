# Custom endpoints

A resource covers create, read, update and delete for one table. Anything else, such as "publish this post", "count the words", "import a CSV" or "start a checkout", is a route you write yourself. `defineEndpoint()` gives that route what a resource has: a permission rule, validated input with the same error shape as model validation, and an entry in the OpenAPI document.

```ts
// layers/example-blog/server/api/blog/word-count.post.ts
import { defineEndpoint, z } from '@knit-framework/core/endpoints'

export default defineEndpoint({
  summary: 'Count the words in a post',
  permission: 'authenticated',
  body: z.object({ postId: z.coerce.number().int().positive() }),
  response: z.object({
    id: z.string().nullable(),
    status: z.enum(['pending', 'running', 'succeeded', 'failed']),
    result: z.object({ postId: z.number(), title: z.string(), words: z.number() }).nullable(),
  }),
  handler: async ({ body }) => {
    const task = await enqueue('blog.word-count', { postId: body.postId })
    return { id: task.id, status: task.status, result: task.result ?? null }
  },
})
```

That route:

- answers 401 to a signed-out visitor, before it reads the body;
- answers `{ "postId": "many" }` with a 422 and `data.issues: [{ path: "postId", … }]`, the same body a resource or the admin returns, so `resourceParseError()` and form code work unchanged;
- hands the handler `body.postId` as a `number`;
- returns only the keys the `response` schema lists;
- shows up in `/api/r/openapi.json` as `POST /api/blog/word-count`, with its permission, body and response schemas.

## Where endpoints live

An endpoint is an ordinary server route: the default export of a file under a layer's `server/api/` (or `server/routes/`). The file name sets the method and the path as usual:

| File | Route |
| --- | --- |
| `server/api/blog/word-count.post.ts` | `POST /api/blog/word-count` |
| `server/api/blog/posts/[id]/publish.post.ts` | `POST /api/blog/posts/:id/publish` |
| `server/api/reports/[...path].get.ts` | `GET /api/reports/:path*` |

Give the file a method suffix (`.get.ts`, `.post.ts`, …). A file without one answers every method; the OpenAPI document lists it as `post` when it has a `body` schema and `get` otherwise.

`defineEndpoint` is auto-imported in server code, but importing it from `@knit-framework/core/endpoints` (which also exports `z`) keeps the file loadable by tests. Use that `z`: it is the zod Knit turns into JSON Schema, and your app doesn't need its own zod dependency.

A running `pnpm dev` picks up new endpoint files. Files that don't call `defineEndpoint` keep working as before; they just aren't in the OpenAPI document.

## Options

| Option | What it does |
| --- | --- |
| `permission` | **Required.** Who may call it; see below. There is no default, so every endpoint says who it is for. |
| `body` | zod schema for the JSON body. Failure: 422 with `data.issues`. Without it the body isn't read and `ctx.body` is `undefined`. |
| `query` | `z.object(...)` for the query string. Values arrive as strings: use `z.coerce.number()`, `z.coerce.boolean()`, `z.enum([...])`. Failure: 400 with `data.issues`. |
| `params` | `z.object(...)` for route parameters (`[id]` in the file name), also strings. Failure: 400 with `data.issues`. |
| `response` | zod schema for the result. The result is parsed with it: object keys it doesn't list are dropped, so a column you add later doesn't leak. A result that doesn't match is a server error (500, logged as [`KNIT_E1506`](errors/KNIT_E1506.md)). |
| `status` | Status of a successful response. Default `200`; use `201` for "created" or `204` for no content. |
| `summary`, `description` | Text for the OpenAPI document (`description` is Markdown). |
| `tags` | OpenAPI tags. Default: the first path segment after `/api`, capitalised (`/api/blog/…` → `Blog`). |
| `operationId` | Default: the method and the path (`postBlogWordCount`, `getReportsByPath`). SDK generators name functions after it. |
| `deprecated` | Marks the operation as deprecated in the document. |
| `rateLimit` | `{ max, window }` (seconds) per caller for this endpoint, or `false` for no limit. Default: the [settings](security.md#rate-limiting), 120 writes a minute and unlimited reads, shared with every other route. Over the limit: 429 with `Retry-After`. |
| `handler` | Does the work; see [The handler](#the-handler). |

A request goes through the steps in this order: rate limit, permission, `params`, `query`, `body`, handler, `response`.

A script or another server calls an endpoint with an [API token](api-tokens.md) (`Authorization: Bearer knit_…`); the permission is checked against the token's user.

## Permission

The rule has the same forms as a [resource rule](resources.md#permissions):

```ts
permission: 'public'                       // anyone
permission: 'authenticated'                // any signed-in user
permission: 'staff'                        // or 'superuser'
permission: 'blog.change_post'             // a permission (typed: unknown codenames don't compile)
permission: ['blog.change_post', 'staff']  // any of them
permission: ctx => ctx.user?.email.endsWith('@example.com') ?? false
```

Signed out, a refusal is a 401; signed in, a 403. Banned users count as signed out. A function rule sees the session but not the input. For a rule about one row ("only the author may publish"), check it in the handler, or let the model's row-level [policy](permissions.md) do it by acting as the user (below).

## The handler

The handler gets one object:

| Key | What it is |
| --- | --- |
| `body`, `query`, `params` | The parsed input, typed from the schemas. Without a schema: `undefined`, the raw query, the raw parameters. |
| `user`, `session` | The signed-in user and session, or `null`. |
| `access`, `can(perm)` | Their roles and permissions. |
| `actor` | The user as the model service sees them: `useModel(table).as(actor)` applies row-level policies. |
| `db` | The request's database (`useDB()`). |
| `event` | The h3 event, for `setCookie`, `getHeader`, `flash()` and the like. |

Return the response body. Throw `createError({ statusCode, statusMessage })` for other errors, or `ValidationError` (from `@knit-framework/core/models`) for a 422 that names a field:

```ts
// layers/example-blog/server/api/blog/posts/[id]/publish.post.ts
import { defineEndpoint, z } from '@knit-framework/core/endpoints'
import { useModel, ValidationError } from '@knit-framework/core/models'

export default defineEndpoint({
  summary: 'Publish a post',
  permission: 'blog.change_post',
  params: z.object({ id: z.coerce.number().int().positive() }),
  body: z.object({ at: z.coerce.date().optional() }),
  response: z.object({ id: z.number(), publishedAt: z.date() }),
  handler: async ({ params, body, actor }) => {
    const posts = useModel(tables.post).as(actor)
    const post = await posts.get(params.id)
    if (!post.body.trim()) throw new ValidationError({ body: 'An empty post can\'t be published.' })
    const saved = await posts.update(params.id, { published: true, publishedAt: body.at ?? new Date() })
    return { id: saved.id, publishedAt: saved.publishedAt! }
  },
})
```

## OpenAPI

Endpoints are listed in the same document as resources, `/api/r/openapi.json` (and `pnpm manage openapi`, no server needed): path and query parameters, the request body, the success response, `x-knit-permission`, the security scheme, and the error responses that can happen (400 for `params`/`query`, 401/403 unless `public`, 422 for `body`). The HTML reference at `/api/r/docs` lists them next to the resources, grouped by tag. `pnpm manage routes` and `describe` show each endpoint's permission next to its file.

Feed the document to an SDK generator (`openapi-typescript`, `orval`, …) to get one typed client for resources and endpoints together.

## Calling an endpoint

From your pages, `$fetch` and `useFetch` infer the response type from the route file:

```ts
const result = await $fetch('/api/blog/word-count', { method: 'POST', body: { postId } })
//    ^? { id: string | null, status: …, result: { postId: number, title: string, words: number } | null }
```

Errors have the resources' shape, so `resourceParseError(error)` gives `{ status, issues, message }`.

**CSRF:** cross-site `POST`/`PUT`/`PATCH`/`DELETE` requests that carry the session cookie get 403, like every `/api/**` route. This holds for an endpoint under `server/routes/` too, which has no `/api/` prefix: the check runs with the endpoint. Same-origin `$fetch` is fine, and `NUXT_KNIT_SECURITY_CSRF_EXEMPT` prefixes are skipped as usual.

## Testing

Over HTTP, with the real server:

```ts
const res = await client.post('/api/blog/word-count', { postId: 'many' })
expect(res.status).toBe(422)
```

Without a server, `runEndpoint()` runs the permission check, validation, handler and response parsing for a request you describe. The test imports the route file, so this suits files that import what they use (auto-imports exist only inside the server):

```ts
import { runEndpoint } from '@knit-framework/core/endpoints'
import wordCount from '../server/api/blog/word-count.post'

await expect(runEndpoint(wordCount, { event, session: null, db, body: () => ({ postId: 1 }) }))
  .rejects.toMatchObject({ statusCode: 401 })
```

Calling the exported handler directly outside the server fails with [`KNIT_E1505`](errors/KNIT_E1505.md).

## Endpoint, resource or plain route?

- **CRUD on one table**, with lists, filters and forms: a [resource](resources.md).
- **Any other JSON API** your pages, a mobile app or another service calls: an endpoint.
- **Not JSON** (a file download, a redirect, a webhook that must read the raw body to check a signature, a feed): a plain `defineEventHandler` route. Check permissions there with `requirePermission(event, …)`.

## See also

- [Resources](resources.md): REST APIs from models, and the OpenAPI document
- [Permissions](permissions.md): row-level policies that `useModel(table).as(actor)` applies
- [Reference: endpoints](reference/endpoints.md)
