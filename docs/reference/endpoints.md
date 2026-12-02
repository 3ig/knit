# Endpoints

Custom API routes with a permission, validated input and an OpenAPI entry: `defineEndpoint`, `runEndpoint`. For concepts and examples, read the [guide](../endpoints.md).

<!-- Generated from the source by scripts/reference. Do not edit: change the TSDoc comments and run `pnpm docs:reference`. -->

## `@knit-framework/core/endpoints`

### checkEndpointRule

Evaluates an endpoint rule. Arrays are "any of". Unknown strings without a dot deny.

```ts
async function checkEndpointRule(rule: EndpointRule, ctx: EndpointAuthContext): Promise<boolean>;
```

`import { checkEndpointRule } from '@knit-framework/core/endpoints'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/endpoints/define.ts#L121)

### clearEndpoints

Forgets every endpoint (tests).

```ts
function clearEndpoints(): void;
```

`import { clearEndpoints } from '@knit-framework/core/endpoints'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/endpoints/registry.ts#L39)

### defaultEndpointTag

The first path segment after `/api`, capitalised (`/api/blog/x` → `Blog`); `API` when there is none.

```ts
function defaultEndpointTag(path: string): string;
```

`import { defaultEndpointTag } from '@knit-framework/core/endpoints'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/endpoints/openapi.ts#L40)

### defineEndpoint

A validated, permission-checked API route, with its schemas in the OpenAPI document.
Export it as the default of a file under a layer's `server/api/` (or `server/routes/`); the file
name sets the method and path as usual (`server/api/blog/word-count.post.ts` →
`POST /api/blog/word-count`), and the route is added to `<prefix>/openapi.json` with its
permission, input and response schemas.

In order, a request: checks `permission` (401 signed out, 403 otherwise), parses `params` and
`query` (400 with `data.issues`), reads and parses the JSON `body` (422 with `data.issues`, the
same shape as model validation), runs `handler`, then parses its result with `response`.

Throws `KNIT_E1504` when `permission` is missing. A result that `response` rejects is a 500 (`KNIT_E1506`).

```ts
function defineEndpoint(options: EndpointOptions): EndpointHandler
```

`import { defineEndpoint } from '@knit-framework/core/endpoints'`

| Parameter | Type | Description |
| --- | --- | --- |
| `options` | `EndpointOptions<Body, Query, Params, Response, Result>` | Permission, schemas, OpenAPI text and the handler; see `EndpointOptions`. |

**Example**

```ts
// layers/blog/server/api/blog/posts/[id]/publish.post.ts
import { z } from 'zod'

export default defineEndpoint({
  summary: 'Publish a post',
  permission: 'blog.change_post',
  params: z.object({ id: z.coerce.number().int().positive() }),
  body: z.object({ at: z.coerce.date().optional() }),
  response: z.object({ id: z.number(), publishedAt: z.date() }),
  handler: async ({ params, body, actor }) => {
    const post = await useModel(tables.post).as(actor).update(params.id, { published: true, publishedAt: body.at ?? new Date() })
    return { id: post.id, publishedAt: post.publishedAt! }
  },
})
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/endpoints/define.ts#L89)

### describeEndpointRule

Human description of an endpoint rule (`x-knit-permission`).

```ts
function describeEndpointRule(rule: EndpointRule): string;
```

`import { describeEndpointRule } from '@knit-framework/core/endpoints'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/endpoints/openapi.ts#L6)

### EndpointAuthContext

What a permission rule gets: the request and who makes it (before the input is read).

```ts
interface EndpointAuthContext {
    event: ResourceEvent;
    session: AuthSession | null;
    user: ResourceUser | null;
    access: AuthAccess;
    can: (perm: KnitPermissionInput) => boolean;
    organization: ActorOrganization | null;
    actor: ModelActor;
    db: ModelDatabase;
}
```

`import { EndpointAuthContext } from '@knit-framework/core/endpoints'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `event` | `ResourceEvent` |  | The request event. Inside Nitro this is the full h3 `H3Event`. |
| `session` | `AuthSession | null` |  | The current session, or `null` when signed out (or banned). |
| `user` | `ResourceUser | null` |  | `null` when signed out (or banned). |
| `access` | `AuthAccess` |  | The user's roles and permissions (empty when signed out). |
| `can` | `(perm: KnitPermissionInput) => boolean` |  | True if the user holds the permission; superusers hold every permission. |
| `organization` | `ActorOrganization | null` |  | The session's active organization and the user's role there, or `null` (see docs/organizations.md). |
| `actor` | `ModelActor` |  | The user as the model service sees it: `useModel(table).as(ctx.actor)` applies row-level policies. |
| `db` | `ModelDatabase` |  | The request's database (`useDB()`). |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/endpoints/types.ts#L16)

### EndpointContext

What the handler gets: the auth context plus the validated input.

```ts
interface EndpointContext<Body, Query, Params> extends EndpointAuthContext {
    body: Body;
    query: Query;
    params: Params;
}
```

`import { EndpointContext } from '@knit-framework/core/endpoints'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `body` | `Body` |  | The JSON body, parsed by the `body` schema (`undefined` without one: the body is not read). |
| `query` | `Query` |  | The query string, parsed by the `query` schema (the raw values without one). |
| `params` | `Params` |  | Route parameters (`[id]` in the file name), parsed by the `params` schema (raw strings without one). |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/endpoints/types.ts#L36)

### EndpointDefinition

A registered endpoint, as the OpenAPI builder and the request runner see it.

```ts
interface EndpointDefinition {
    kind: 'knit-endpoint';
    options: EndpointOptions<z.ZodType | undefined, EndpointObjectSchema | undefined, EndpointObjectSchema | undefined, z.ZodType | undefined, unknown>;
}
```

`import { EndpointDefinition } from '@knit-framework/core/endpoints'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `kind` | `'knit-endpoint'` |  | Marks the object as an endpoint definition. |
| `options` | `EndpointOptions<z.ZodType | undefined, EndpointObjectSchema | undefined, EndpointObjectSchema | undefined, z.ZodType | undefined, unknown>` |  | The options given to `defineEndpoint()`. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/endpoints/types.ts#L104)

### EndpointHandler

What `defineEndpoint()` returns: a Nitro event handler carrying its definition.

```ts
type EndpointHandler<Output> = ((event: ResourceEvent) => Promise<Output>) & {
    readonly __is_handler__: true;
    readonly knitEndpoint: EndpointDefinition;
};
```

`import { EndpointHandler } from '@knit-framework/core/endpoints'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/endpoints/types.ts#L112)

### EndpointModule

A route file as the barrel lists it: its route and the imported module.

```ts
interface EndpointModule {
    method: string;
    path: string;
    file?: string;
    module: Record<string, unknown>;
}
```

`import { EndpointModule } from '@knit-framework/core/endpoints'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `method` | `string` |  | HTTP method from the file name, or `ANY`. |
| `path` | `string` |  | Route path with `:param` placeholders. |
| `file?` | `string` |  | The file, relative to the project (for messages). |
| `module` | `Record<string, unknown>` |  | The imported module; its default export is checked for `defineEndpoint()`. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/endpoints/registry.ts#L6)

### EndpointObjectSchema

A zod object schema, as `query` and `params` take.

```ts
type EndpointObjectSchema = z.ZodObject<z.ZodRawShape>;
```

`import { EndpointObjectSchema } from '@knit-framework/core/endpoints'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/endpoints/types.ts#L13)

### endpointOf

The endpoint definition carried by a module export, or `undefined` for anything else.

```ts
function endpointOf(value: unknown): EndpointDefinition | undefined;
```

`import { endpointOf } from '@knit-framework/core/endpoints'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/endpoints/define.ts#L112)

### EndpointOptions

Options for `defineEndpoint()`.

```ts
interface EndpointOptions<Body extends z.ZodType | undefined, Query extends EndpointObjectSchema | undefined, Params extends EndpointObjectSchema | undefined, Response extends z.ZodType | undefined, Result> {
    permission: EndpointRule;
    summary?: string;
    description?: string;
    tags?: readonly string[];
    operationId?: string;
    deprecated?: boolean;
    status?: number;
    body?: Body;
    query?: Query;
    params?: Params;
    response?: Response;
    handler: (ctx: EndpointContext<SchemaOutput<Body, undefined>, SchemaOutput<Query, Record<string, unknown>>, SchemaOutput<Params, Record<string, string>>>) => MaybePromise<Response extends z.ZodType ? z.input<Response> : Result>;
}
```

`import { EndpointOptions } from '@knit-framework/core/endpoints'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `permission` | `EndpointRule` |  | Who may call it. Required: there is no default, so every endpoint states its rule. |
| `summary?` | `string` |  | One line for the OpenAPI document. |
| `description?` | `string` |  | Longer description for the OpenAPI document (Markdown). |
| `tags?` | `readonly string[]` |  | OpenAPI tags. Default: the first path segment after `/api` (`blog` → `Blog`). |
| `operationId?` | `string` |  | OpenAPI `operationId`. Default: from the method and path (`postBlogWordCount`). |
| `deprecated?` | `boolean` |  | Marks the operation as deprecated in the OpenAPI document. |
| `status?` | `number` | `200` | Status of a successful response. |
| `body?` | `Body` |  | Schema for the JSON body. Failures are a 422 with `data.issues`, like model validation. |
| `query?` | `Query` |  | Schema for the query string. Values arrive as strings: use `z.coerce.number()` and friends. Failures are a 400. |
| `params?` | `Params` |  | Schema for the route parameters. Values arrive as strings. Failures are a 400. |
| `response?` | `Response` |  | Schema for the response. The handler's result is parsed with it (unknown keys of objects are dropped, so nothing leaks by accident) and it types the response for the OpenAPI document. |
| `handler` | `( ctx: EndpointContext<SchemaOutput<Body, undefined>, SchemaOutput<Query, Record<string, unknown>>, SchemaOutput<Params, Record<string, string>>>, ) => MaybePromise<Response extends z.ZodType ? z.input<Response> : Result>` |  | Does the work. Return the response body (JSON), or throw an h3 error / `ValidationError`. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/endpoints/types.ts#L62)

### endpointPaths

Paths and tags for the endpoints, in the shape of the resources' document.

```ts
function endpointPaths(endpoints: readonly EndpointRoute[]): {
    paths: Record<string, Record<string, unknown>>;
    tags: string[];
};
```

`import { endpointPaths } from '@knit-framework/core/endpoints'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/endpoints/openapi.ts#L68)

### EndpointPermissionError

401 / 403 from an endpoint (an h3 error by duck typing, like the model errors).

```ts
class EndpointPermissionError extends ModelError {
    readonly statusCode: 401 | 403;
    readonly statusMessage: string;
    constructor(signedIn: boolean);
}
```

`import { EndpointPermissionError } from '@knit-framework/core/endpoints'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/endpoints/define.ts#L20)

### EndpointRequest

A request as `runEndpoint()` needs it, already read from the event.

```ts
interface EndpointRequest {
    event: ResourceEvent;
    session: AuthSession | null;
    organization?: ActorOrganization | null;
    db: ModelDatabase;
    params?: Record<string, string>;
    query?: Record<string, unknown>;
    body?: () => MaybePromise<unknown>;
}
```

`import { EndpointRequest } from '@knit-framework/core/endpoints'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `event` | `ResourceEvent` |  | The request event (in tests, `{ path, headers }` is enough). |
| `session` | `AuthSession | null` |  | The session (banned users are treated as signed out). |
| `organization?` | `ActorOrganization | null` |  | The session's active organization and the user's role there. Default: none. |
| `db` | `ModelDatabase` |  | The database the handler gets as `ctx.db`. |
| `params?` | `Record<string, string>` |  | Route parameters, decoded. |
| `query?` | `Record<string, unknown>` |  | The parsed query string. |
| `body?` | `() => MaybePromise<unknown>` |  | Reads the body; called only when the endpoint has a `body` schema. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/endpoints/define.ts#L133)

### EndpointRequestError

400 from an endpoint whose query string or route parameters fail their schema; `data.issues` says why.

```ts
class EndpointRequestError extends ModelError {
    readonly statusCode;
    readonly statusMessage: string;
    declare data: {
        issues: FieldIssue[];
    };
    constructor(part: 'query' | 'params', issues: FieldIssue[]);
}
```

`import { EndpointRequestError } from '@knit-framework/core/endpoints'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/endpoints/define.ts#L33)

### EndpointRoute

An endpoint with the route it is served at, as discovered from its file name.

```ts
interface EndpointRoute {
    method: string;
    path: string;
    file?: string;
    definition: EndpointDefinition;
}
```

`import { EndpointRoute } from '@knit-framework/core/endpoints'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `method` | `string` |  | HTTP method from the file name (`.post.ts`), or `ANY` without one. |
| `path` | `string` |  | Route path, with `:param` placeholders (`/api/blog/posts/:slug`). |
| `file?` | `string` |  | The file, relative to the project (for messages). |
| `definition` | `EndpointDefinition` |  | The endpoint's options. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/endpoints/types.ts#L120)

### EndpointRule

Who may call the endpoint:
- `'public'`: anyone; `'authenticated'`: any signed-in user; `'staff'` / `'superuser'`: by role
- `'<app>.<codename>'`: a permission (`blog.add_comment`)
- a function `(ctx) => boolean`, which sees the session but not the input
- an array: allowed if **any** entry allows

```ts
type EndpointRule = ResourceLevel | KnitPermissionRule | ((ctx: EndpointAuthContext) => MaybePromise<boolean>) | readonly EndpointRule[];
```

`import { EndpointRule } from '@knit-framework/core/endpoints'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/endpoints/types.ts#L52)

### EndpointRunner

Serves an endpoint inside the server: reads the request, calls `runEndpoint()`, sets the status.

```ts
type EndpointRunner = (definition: EndpointDefinition, event: ResourceEvent) => Promise<unknown>;
```

`import { EndpointRunner } from '@knit-framework/core/endpoints'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/endpoints/define.ts#L47)

### getEndpoints

Every registered endpoint, sorted by path then method.

```ts
function getEndpoints(): EndpointRoute[];
```

`import { getEndpoints } from '@knit-framework/core/endpoints'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/endpoints/registry.ts#L34)

### openApiMethod

The OpenAPI method for a route. Files without a method suffix answer every method; they are
documented as `post` when they take a body, `get` otherwise.

```ts
function openApiMethod(route: EndpointRoute): string;
```

`import { openApiMethod } from '@knit-framework/core/endpoints'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/endpoints/openapi.ts#L25)

### openApiPath

`/api/blog/posts/:slug` → `/api/blog/posts/{slug}` (catch-alls and optional segments too).

```ts
function openApiPath(path: string): string;
```

`import { openApiPath } from '@knit-framework/core/endpoints'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/endpoints/openapi.ts#L13)

### registerEndpointModules

Registers every module whose default export is a `defineEndpoint()`; others are skipped. A later file for the same route wins.

```ts
function registerEndpointModules(modules: readonly EndpointModule[]): void;
```

`import { registerEndpointModules } from '@knit-framework/core/endpoints'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/endpoints/registry.ts#L20)

### runEndpoint

Runs an endpoint for a request that is already read: permission, input validation, handler,
response parsing. The server calls it for every request; tests can call it directly.

```ts
async function runEndpoint(endpoint: EndpointDefinition | EndpointHandler<unknown>, request: EndpointRequest): Promise<unknown>;
```

`import { runEndpoint } from '@knit-framework/core/endpoints'`

**Example**

```ts
import { runEndpoint } from '@knit-framework/core/endpoints'
import wordCount from '../server/api/blog/word-count.post'

await expect(runEndpoint(wordCount, { event, session: null, db, body: () => ({ postId: 1 }) }))
  .rejects.toMatchObject({ statusCode: 401 })
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/endpoints/define.ts#L162)

### SchemaOutput

The output type of an optional schema, or `Fallback` without one.

```ts
type SchemaOutput<S, Fallback> = S extends z.ZodType ? z.output<S> : Fallback;
```

`import { SchemaOutput } from '@knit-framework/core/endpoints'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/endpoints/types.ts#L59)

### setEndpointRunner

Installs the request runner. The server does this at startup (`server/plugins/knit-endpoints.ts`).

```ts
function setEndpointRunner(next: EndpointRunner | undefined): void;
```

`import { setEndpointRunner } from '@knit-framework/core/endpoints'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/endpoints/define.ts#L52)

### z

zod, re-exported so endpoint schemas use the same zod as Knit (which turns them into JSON
Schema for the OpenAPI document). Apps don't need their own zod dependency.

```ts
const z: typeof import("./external.d.cts")
```

`import { z } from '@knit-framework/core/endpoints'`

**Example**

```ts
import { defineEndpoint, z } from '@knit-framework/core/endpoints'
```

[Source](https://github.com/3ig/knit/blob/main/node_modules/.pnpm/zod@4.6.7/node_modules/zod/v4/classic/external.d.cts#L1)

## See also

- [API reference](index.md)
