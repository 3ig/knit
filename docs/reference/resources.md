# Resources

REST APIs from models: `defineResource`, permission rules and the client types. For concepts and examples, read the [guide](../resources.md).

<!-- Generated from the source by scripts/reference. Do not edit: change the TSDoc comments and run `pnpm docs:reference`. -->

## `@knit-framework/core/resources`

### allOf

Allowed only if every rule allows.

```ts
function allOf<T extends PgTable>(...rules: ResourceRule<T>[]): (ctx: ResourceContext<T>) => Promise<boolean>;
```

`import { allOf } from '@knit-framework/core/resources'`

**Example**

```ts
permissions: {
  // the author may edit, but only while they still hold the permission
  update: allOf(isOwner('authorId'), 'blog.change_comment'),
}
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/resources/permissions.ts#L103)

### anyOf

Allowed if any rule allows (the same as passing an array).

```ts
function anyOf<T extends PgTable>(...rules: ResourceRule<T>[]): ResourceRule<T>;
```

`import { anyOf } from '@knit-framework/core/resources'`

**Example**

```ts
permissions: {
  delete: anyOf(isOwner('authorId'), 'staff'),
}
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/resources/permissions.ts#L121)

### buildOpenApiDocument

Builds the OpenAPI 3.1 document (served at `<prefix>/openapi.json`).

```ts
function buildOpenApiDocument(resources: readonly ResourceDefinition[], options: OpenApiOptions): OpenApiDocument;
```

`import { buildOpenApiDocument } from '@knit-framework/core/resources'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/resources/openapi.ts#L155)

### checkRule

Evaluates one rule. Arrays are "any of". Unknown strings without a dot deny.

```ts
async function checkRule<T extends PgTable>(rule: ResourceRule<T> | null, ctx: ResourceContext<T>): Promise<boolean>;
```

`import { checkRule } from '@knit-framework/core/resources'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/resources/permissions.ts#L60)

### createResource

`POST <prefix>/<slug>`: validated by `useModel` (validators, `clean()`, signals).

```ts
async function createResource(ctx: ResourceContext, body: unknown): Promise<SerializedRow>;
```

`import { createResource } from '@knit-framework/core/resources'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/resources/service.ts#L251)

### defineResource

Exposes a table as a public REST resource.
Export the result from a layer's `server/resources/<name>.ts`; it is discovered at build time
and served under `/api/r/<slug>` (list, create, retrieve, update, delete, `_schema`,
`_choices` and OpenAPI). Every write goes through `useModel(table)`, so validators, `clean()`
and signals run.

The literal `slug`, the `filterFields` and the return type of `serialize` end up in
`Knit.Resources`, which types `useResource('comments')` on the client.

Throws `KNIT_E1502` for an invalid or reserved slug.

```ts
function defineResource(table: PgTable, options?: ResourceOptions): ResourceDefinition
```

`import { defineResource } from '@knit-framework/core/resources'`

| Parameter | Type | Description |
| --- | --- | --- |
| `table` | `T` | The Drizzle table to expose. |
| `options` | `ResourceOptions<T, P, Slug, Filter, Serialized>` | Fields, permissions, scope, hooks and serializer; see `ResourceOptions`. |

**Example**

```ts
import { defineResource, isOwner } from '@knit-framework/core/resources'
import { comment } from '../database/schema'

export default defineResource(comment, {
  slug: 'comments',
  fields: ['id', 'postId', 'authorId', 'body', 'approved', 'createdAt'],
  readonlyFields: ['authorId', 'approved', 'createdAt'],
  filterFields: ['postId'],
  permissions: { list: 'public', create: 'authenticated', update: [isOwner('authorId'), 'blog.change_comment'] },
  scope: ctx => (ctx.can('blog.change_comment') ? undefined : { approved: true }),
  beforeCreate: (data, ctx) => ({ ...data, authorId: ctx.user!.id }),
})
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/resources/define.ts#L42)

### deleteResource

`DELETE <prefix>/<slug>/<id>`: through `useModel` (delete signals fire).

```ts
async function deleteResource(ctx: ResourceContext, rawId: string): Promise<void>;
```

`import { deleteResource } from '@knit-framework/core/resources'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/resources/service.ts#L274)

### getResource

The resource registered under `slug`, or `undefined`.

```ts
function getResource(slug: string): ResourceDefinition | undefined;
```

`import { getResource } from '@knit-framework/core/resources'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/resources/registry.ts#L46)

### getResources

Every registered resource.

```ts
function getResources(): ResourceDefinition[];
```

`import { getResources } from '@knit-framework/core/resources'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/resources/registry.ts#L51)

### isOwner

Row-level rule: the signed-in user owns the row (`row[field] === user.id`).
Without a row (create, list, `_schema`) it is false.

```ts
function isOwner<T extends PgTable>(field: Extract<keyof T['$inferSelect'], string>): (ctx: ResourceContext<T>) => boolean;
```

`import { isOwner } from '@knit-framework/core/resources'`

| Parameter | Type | Description |
| --- | --- | --- |
| `field` | `Extract<keyof T["$inferSelect"], string>` | The column holding the owner's user id. |

**Example**

```ts
permissions: {
  update: isOwner('authorId'),
  delete: [isOwner('authorId'), 'blog.delete_comment'],
}
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/resources/permissions.ts#L137)

### JsonSchema

A JSON Schema object, as embedded in the OpenAPI document.

```ts
type JsonSchema = Record<string, unknown>;
```

`import { JsonSchema } from '@knit-framework/core/resources'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/resources/json-schema.ts#L5)

### KnitResources

The project's public resources by slug: `Knit.Resources['comments']['row']` is a comment as the API returns it.

```ts
type KnitResources = { [slug: string]: { table: PgTable, row: object, input: object, filterFields: string } }
```

`import { KnitResources } from '@knit-framework/core/resources'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/knit-types.ts#L325)

### KnitResourceSlug

A registered resource slug; `string` when the project has no resources.

```ts
type KnitResourceSlug = OrString<keyof KnitResources & string>;
```

`import { KnitResourceSlug } from '@knit-framework/core/resources'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/knit-types.ts#L328)

### KnitResourceSlugInput

What slug props accept: the known slugs (for autocompletion) and any other string.

Spelled so that Vue's props compiler still reads `String` as the runtime type of a prop
(`<KnitModelForm resource>`): both members are visibly `string & …`, and `NonNullable<unknown>`
is `{}` without looking like an object type.

```ts
type KnitResourceSlugInput = (string & KnitResourceSlug) | (string & NonNullable<unknown>);
```

`import { KnitResourceSlugInput } from '@knit-framework/core/resources'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/knit-types.ts#L337)

### listResource

`GET <prefix>/<slug>`: numbered pages with a total, or, for a request with `?cursor=` (and
always for a `pagination: 'cursor'` resource), a cursor page: no count, `next` for the page after.

```ts
async function listResource(ctx: ResourceContext, query: ResourceQuery): Promise<ResourcePage<SerializedRow> | ResourceCursorPage<SerializedRow>>;
```

`import { listResource } from '@knit-framework/core/resources'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/resources/service.ts#L162)

### OpenApiDocument

The OpenAPI 3.1 document served at `<prefix>/openapi.json`.

```ts
interface OpenApiDocument {
    openapi: '3.1.0';
    info: {
        title: string;
        version: string;
        description?: string;
    };
    servers?: {
        url: string;
    }[];
    tags: {
        name: string;
        description?: string;
    }[];
    paths: Record<string, Record<string, unknown>>;
    components: {
        schemas: Record<string, JsonSchema>;
        securitySchemes: Record<string, JsonSchema>;
        responses: Record<string, JsonSchema>;
    };
}
```

`import { OpenApiDocument } from '@knit-framework/core/resources'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `openapi` | `'3.1.0'` |  | OpenAPI version. |
| `info` | `{ title: string, version: string, description?: string }` |  | API title, version and description. |
| `servers?` | `{ url: string }[]` |  | Base URL of the API, when `serverUrl` was given. |
| `tags` | `{ name: string, description?: string }[]` |  | One tag per resource, then the endpoints' tags. |
| `paths` | `Record<string, Record<string, unknown>>` |  | Operations by path and HTTP method. |
| `components` | `{ schemas: Record<string, JsonSchema> securitySchemes: Record<string, JsonSchema> responses: Record<string, JsonSchema> }` |  | Shared schemas (`<Label>`, `<Label>Create`, `<Label>Update`, `<Label>Page`), security schemes and error responses. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/resources/openapi.ts#L24)

### OpenApiOptions

Options for `buildOpenApiDocument()`.

```ts
interface OpenApiOptions {
    prefix: string;
    title?: string;
    version?: string;
    description?: string;
    serverUrl?: string;
    endpoints?: readonly EndpointRoute[];
    apiTokens?: boolean;
    rateLimit?: boolean;
}
```

`import { OpenApiOptions } from '@knit-framework/core/resources'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `prefix` | `string` |  | URL prefix of the resource endpoints, e.g. `/api/r`. |
| `title?` | `string` | `'Knit resources'` | `info.title` of the document. |
| `version?` | `string` | `'1.0.0'` | `info.version` of the document. |
| `description?` | `string` |  | `info.description` of the document. |
| `serverUrl?` | `string` |  | Absolute base URL for `servers` (omitted when empty: paths are then relative to the host). |
| `endpoints?` | `readonly EndpointRoute[]` |  | Custom routes declared with `defineEndpoint()`, documented next to the resources. |
| `apiTokens?` | `boolean` |  | API tokens are on (`knit.auth.apiTokens.enabled`): documents the bearer scheme on every operation that takes a session. |
| `rateLimit?` | `boolean` |  | Rate limiting is on (`knit.rateLimit.enabled`): documents the 429 on every operation. Default: true. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/resources/openapi.ts#L44)

### registerResource

Registers one resource. A different table under the same slug is an error.

```ts
function registerResource<T extends PgTable>(resource: ResourceDefinition<T>): void;
```

`import { registerResource } from '@knit-framework/core/resources'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/resources/registry.ts#L18)

### ResourceAction

One of the five resource actions: `list`, `retrieve`, `create`, `update`, `delete`.

```ts
type ResourceAction = (typeof RESOURCE_ACTIONS)[number];
```

`import { ResourceAction } from '@knit-framework/core/resources'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/resources.ts#L14)

### resourceChoices

`GET <prefix>/<slug>/_choices/<field>`: `{ value, label }` options for a foreign key, read
through the resource that exposes the target table — its `list` permission and `scope` apply.

```ts
async function resourceChoices(ctx: ResourceContext, field: string, query: ResourceQuery): Promise<ResourceChoice[]>;
```

`import { resourceChoices } from '@knit-framework/core/resources'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/resources/service.ts#L330)

### ResourceContext

Everything a permission rule, scope, hook or serializer gets.

```ts
interface ResourceContext<T extends PgTable = PgTable> {
    event: ResourceEvent;
    action: ResourceAction;
    session: AuthSession | null;
    user: ResourceUser | null;
    access: AuthAccess;
    can: (perm: KnitPermissionInput) => boolean;
    organization?: ActorOrganization | null;
    db: ModelDatabase;
    resource: ResourceDefinition<T>;
    row?: Row<T>;
}
```

`import { ResourceContext } from '@knit-framework/core/resources'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `event` | `ResourceEvent` |  | The request event; use it with h3 helpers such as `getQuery` and `getHeader`. |
| `action` | `ResourceAction` |  | The action being performed: `list`, `retrieve`, `create`, `update` or `delete`. |
| `session` | `AuthSession | null` |  | The current session, or `null` when signed out (or banned). |
| `user` | `ResourceUser | null` |  | `null` when signed out (or banned). |
| `access` | `AuthAccess` |  | The user's roles and permissions (empty when signed out). |
| `can` | `(perm: KnitPermissionInput) => boolean` |  | True if the user holds the permission; superusers hold every permission. |
| `organization?` | `ActorOrganization | null` |  | The session's active organization and the user's role there, or `null` (see docs/organizations.md). |
| `db` | `ModelDatabase` |  | The request's database (`useDB()`). |
| `resource` | `ResourceDefinition<T>` |  | The resource handling the request. |
| `row?` | `Row<T>` |  | The row being retrieved, updated or deleted (inside `scope`), for row-level rules. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/resources/types.ts#L30)

### ResourceDefinition

A resource returned by `defineResource()`; export it from `<layer>/server/resources/*.ts`.

```ts
interface ResourceDefinition<T extends PgTable = PgTable, Slug extends string = string, Filter extends string = string, Serialized = never> {
    readonly 'kind': 'knit-resource';
    readonly 'table': T;
    readonly 'slug': Slug;
    readonly 'options': ResourceOptions<T, unknown>;
    readonly '~types'?: KnitResourceTypeInfo<Filter, Serialized>;
}
```

`import { ResourceDefinition } from '@knit-framework/core/resources'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/resources/types.ts#L199)

### ResourceEvent

The request event. Inside Nitro this is the full h3 `H3Event` (merged in by
`server/utils/resources.ts`); it is declared structurally here so this module needs no h3 import.
Inside Nitro, `ctx.event` is the full h3 event (use it with `getQuery`, `getHeader`, …).

```ts
interface ResourceEvent {
    path: string;
    headers: Headers;
}
```

`import { ResourceEvent } from '@knit-framework/core/resources'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `path` | `string` |  | Request path, including the query string. |
| `headers` | `Headers` |  | Request headers. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/resources/types.ts#L22)

### ResourceLevel

A built-in permission level: `public`, `authenticated`, `staff` or `superuser`.

```ts
type ResourceLevel = (typeof RESOURCE_LEVELS)[number];
```

`import { ResourceLevel } from '@knit-framework/core/resources'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/resources.ts#L19)

### ResourceOptions

`Slug`, `Filter` and `Serialized` are inferred by `defineResource()` from the literal `slug`,
the literal `filterFields` and what `serialize` returns; they type `useResource('<slug>')`.

```ts
interface ResourceOptions<T extends PgTable, P = undefined, Slug extends string = string, Filter extends FieldKey<T> = FieldKey<T>, Serialized extends SerializedRow = SerializedRow> {
    slug?: Slug;
    label?: string;
    labelPlural?: string;
    fields?: readonly FieldKey<T>[];
    exclude?: readonly FieldKey<T>[];
    readonlyFields?: readonly FieldKey<T>[];
    searchFields?: readonly FieldKey<T>[];
    filterFields?: readonly Filter[];
    orderingFields?: readonly FieldKey<T>[];
    ordering?: readonly (FieldKey<T> | `-${FieldKey<T>}`)[];
    perPage?: number;
    maxPerPage?: number;
    pagination?: 'page' | 'cursor';
    displayField?: FieldKey<T>;
    widgets?: Partial<Record<FieldKey<T>, AdminWidget>>;
    labels?: Partial<Record<FieldKey<T>, string>>;
    help?: Partial<Record<FieldKey<T>, string>>;
    permissions?: ResourcePermissions<T>;
    rateLimit?: RateLimitOption | {
        read?: RateLimitOption;
        write?: RateLimitOption;
    };
    scope?: (ctx: ResourceContext<T>) => MaybePromise<WhereInput<T> | undefined>;
    beforeCreate?: (data: Partial<NewRow<T>>, ctx: ResourceContext<T>) => MaybePromise<Partial<NewRow<T>> | void>;
    beforeUpdate?: (data: Partial<NewRow<T>>, ctx: ResourceContext<T>) => MaybePromise<Partial<NewRow<T>> | void>;
    prefetch?: (rows: Row<T>[], ctx: ResourceContext<T>) => MaybePromise<P>;
    serialize?: (row: Row<T>, ctx: ResourceContext<T>, prefetched: P) => MaybePromise<Serialized>;
}
```

`import { ResourceOptions } from '@knit-framework/core/resources'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `slug?` | `Slug` | `the table name` | URL segment: `<prefix>/<slug>`. Letters, digits, `-` and `_`; not `openapi.json`, `docs`, `_schema` or `_choices`. |
| `label?` | `string` | `the model's 'verboseName'` | Singular label (OpenAPI schema name, form titles, messages). |
| `labelPlural?` | `string` | `the model's 'verboseNamePlural'` | Plural label (OpenAPI tag, messages). |
| `fields?` | `readonly FieldKey<T>[]` | `every field` | Only these fields are exposed, in this order. The primary key is always included. |
| `exclude?` | `readonly FieldKey<T>[]` |  | Never exposed. |
| `readonlyFields?` | `readonly FieldKey<T>[]` |  | Exposed but never written from request bodies; hooks may still set them. Generated columns and default-valued primary keys are always read-only. |
| `searchFields?` | `readonly FieldKey<T>[]` |  | Matched with ILIKE by `?q=`. Defaults to the model's `searchFields` (`defineModelMeta`); `[]` turns the search off. |
| `filterFields?` | `readonly Filter[]` |  | Filterable with `?<field>=value` (exact match), `__gte`/`__lte` (dates) and `__year`/`__month`/`__day`. Other query parameters are ignored. Also limits the `filters` keys of `useResource('<slug>').list()`. |
| `orderingFields?` | `readonly FieldKey<T>[]` | `every visible scalar field` | Fields allowed in `?sort=`; anything else is a 400. |
| `ordering?` | `readonly (FieldKey<T> | '-${FieldKey<T>}')[]` | `the model's 'ordering', else the primary key descending` | Default order. The primary key is always the tiebreaker. |
| `perPage?` | `number` | `the model's 'perPage', else 20` | Default page size. |
| `maxPerPage?` | `number` | `100` | Largest `?perPage=` honoured. |
| `pagination?` | `'page' | 'cursor'` | `'page'` | How lists are paged. `'page'`: numbered pages with a total (`?page=`), and cursor pages for a request that sends `?cursor=`. `'cursor'`: cursor pages only, so the table is never counted; `?page=` is a 400. Use it for large tables. |
| `displayField?` | `FieldKey<T>` | `name/title/label/email/slug, else the primary key` | Field used to label rows in `_choices`. |
| `widgets?` | `Partial<Record<FieldKey<T>, AdminWidget>>` |  | Form widget overrides (same widgets as the admin). Inferred from the column by default. |
| `labels?` | `Partial<Record<FieldKey<T>, string>>` |  | Form field labels. Inferred from the field name by default. |
| `help?` | `Partial<Record<FieldKey<T>, string>>` |  | Help text under form fields. |
| `permissions?` | `ResourcePermissions<T>` | `reads ('list', 'retrieve') ''public''; writes ('create', 'update', 'delete') denied` | A rule per action. Signed out and denied is a 401, signed in and denied a 403. |
| `rateLimit?` | `RateLimitOption | { read?: RateLimitOption, write?: RateLimitOption }` | `the 'knit.rateLimit.reads' / 'knit.rateLimit.writes' settings, shared with every other route` | How often one caller (a token, a signed-in user, else an address) may call this resource: one rule for everything, or one each for reads and writes. `false` is no limit. Over the limit is a 429 with `Retry-After`. |
| `scope?` | `(ctx: ResourceContext<T>) => MaybePromise<WhereInput<T> | undefined>` |  | Row-level scoping: rows outside the returned filter (`{ field: value }`, `sql` or a callback) don't exist for this request and answer 404 (list, retrieve, update and delete; `ctx.action` says which). `undefined` = all rows. |
| `beforeCreate?` | `(data: Partial<NewRow<T>>, ctx: ResourceContext<T>) => MaybePromise<Partial<NewRow<T>> | void>` |  | Receives the writable fields from the request body before `useModel().create`; returns the data to write. Keys it adds are written even if read-only. |
| `beforeUpdate?` | `(data: Partial<NewRow<T>>, ctx: ResourceContext<T>) => MaybePromise<Partial<NewRow<T>> | void>` |  | Same as `beforeCreate`, for updates; `ctx.row` is the stored row. |
| `prefetch?` | `(rows: Row<T>[], ctx: ResourceContext<T>) => MaybePromise<P>` |  | Runs once per response before `serialize`, with every row about to be serialized: load related data in one query and return it. |
| `serialize?` | `(row: Row<T>, ctx: ResourceContext<T>, prefetched: P) => MaybePromise<Serialized>` | `the visible fields` | Shapes one row for output. `row` is the full row (excluded fields included). |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/resources/types.ts#L76)

### ResourcePermissionError

401 / 403 from a resource endpoint (an h3 error by duck typing, like the model errors).

```ts
class ResourcePermissionError extends ModelError {
    readonly statusCode: 401 | 403;
    readonly statusMessage: string;
    constructor(signedIn: boolean, action: ResourceAction, label: string);
}
```

`import { ResourcePermissionError } from '@knit-framework/core/resources'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/resources/permissions.ts#L145)

### ResourcePermissions

A rule per action. Actions left out use the defaults: reads `'public'`, writes denied.

```ts
type ResourcePermissions<T extends PgTable = PgTable> = Partial<Record<ResourceAction, ResourceRule<T>>>;
```

`import { ResourcePermissions } from '@knit-framework/core/resources'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/resources/types.ts#L67)

### ResourceQuery

Raw query parameters (`getQuery(event)`).

```ts
type ResourceQuery = Record<string, unknown>;
```

`import { ResourceQuery } from '@knit-framework/core/resources'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/resources/service.ts#L26)

### ResourceRequestError

400 / 404 / 405 from a resource endpoint.

```ts
class ResourceRequestError extends ModelError {
    readonly statusMessage: string;
    constructor(readonly statusCode: 400 | 404 | 405, message: string);
}
```

`import { ResourceRequestError } from '@knit-framework/core/resources'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/resources/permissions.ts#L158)

### ResourceRule

Who may perform an action:
- `'public'`: anyone; `'authenticated'`: any signed-in user; `'staff'` / `'superuser'`: by role
- `'<app>.<codename>'`: a permission (`blog.add_comment`)
- a function `(ctx) => boolean`; it sees `ctx.row` on retrieve/update/delete
- an array: allowed if **any** entry allows (use `allOf(...)` for "all of")

```ts
type ResourceRule<T extends PgTable = PgTable> = ResourceLevel | KnitPermissionRule | ((ctx: ResourceContext<T>) => MaybePromise<boolean>) | readonly ResourceRule<T>[];
```

`import { ResourceRule } from '@knit-framework/core/resources'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/resources/types.ts#L60)

### resourceSchema

`GET <prefix>/<slug>/_schema`: form metadata (the admin's widgets) for the visible fields.

```ts
async function resourceSchema(ctx: ResourceContext, prefix: string): Promise<ResourceSchema>;
```

`import { resourceSchema } from '@knit-framework/core/resources'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/resources/service.ts#L294)

### ResourceUser

The signed-in user as resources see it.

```ts
type ResourceUser = AuthSession['user'];
```

`import { ResourceUser } from '@knit-framework/core/resources'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/resources/types.ts#L16)

### retrieveResource

`GET <prefix>/<slug>/<id>`

```ts
async function retrieveResource(ctx: ResourceContext, rawId: string): Promise<SerializedRow>;
```

`import { retrieveResource } from '@knit-framework/core/resources'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/resources/service.ts#L233)

### SerializedRow

What `serialize` returns: any JSON-serializable object.

```ts
type SerializedRow = Record<string, unknown>;
```

`import { SerializedRow } from '@knit-framework/core/resources'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/resources/types.ts#L70)

### updateResource

`PATCH <prefix>/<slug>/<id>`: partial update through `useModel`.

```ts
async function updateResource(ctx: ResourceContext, rawId: string, body: unknown): Promise<SerializedRow>;
```

`import { updateResource } from '@knit-framework/core/resources'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/resources/service.ts#L262)

## `@knit-framework/core/resources/types`

### DEFAULT_RESOURCE_PREFIX

Default URL prefix of the generated endpoints (override with `knitResources.prefix`).

```ts
const DEFAULT_RESOURCE_PREFIX: "/api/r"
```

`import { DEFAULT_RESOURCE_PREFIX } from '@knit-framework/core/resources/types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/resources.ts#L9)

### KNIT_FIELD_INPUT_LABELS

Default (English) UI strings of `<KnitFieldInput>`.

```ts
const KNIT_FIELD_INPUT_LABELS: KnitFieldInputLabels
```

`import { KNIT_FIELD_INPUT_LABELS } from '@knit-framework/core/resources/types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/resources.ts#L158)

### KNIT_MODEL_FORM_LABELS

Default (English) UI strings of `<KnitModelForm>`.

```ts
const KNIT_MODEL_FORM_LABELS: KnitModelFormLabels
```

`import { KNIT_MODEL_FORM_LABELS } from '@knit-framework/core/resources/types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/resources.ts#L184)

### KnitFieldInputLabels

`{label}` is replaced by the field label (lower case).

```ts
interface KnitFieldInputLabels {
    select: string;
    search: string;
    noMatches: string;
    notFound: string;
    idPlaceholder: string;
    lookup: string;
}
```

`import { KnitFieldInputLabels } from '@knit-framework/core/resources/types'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `select` | `string` |  | Placeholder of a select or relation input. |
| `search` | `string` |  | Placeholder of the relation search box. |
| `noMatches` | `string` |  | Shown when a relation search finds nothing. |
| `notFound` | `string` |  | Shown when a raw-id field points at a missing row. |
| `idPlaceholder` | `string` |  | Placeholder of a raw-id input. |
| `lookup` | `string` |  | Label of the raw-id lookup button. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/resources.ts#L142)

### KnitModelFormLabels

UI strings of `<KnitModelForm>`; pass translated strings through its `labels` prop.

```ts
interface KnitModelFormLabels {
    create: string;
    save: string;
    cancel: string;
    loading: string;
    error: string;
    forbidden: string;
}
```

`import { KnitModelFormLabels } from '@knit-framework/core/resources/types'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `create` | `string` |  | Submit button when creating. |
| `save` | `string` |  | Submit button when editing. |
| `cancel` | `string` |  | Cancel button (with `cancelable`). |
| `loading` | `string` |  | Shown while the schema loads. |
| `error` | `string` |  | Toast/alert title after a failed save. |
| `forbidden` | `string` |  | Shown when the user may not create/update. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/resources.ts#L168)

### RESOURCE_ACTIONS

The five resource actions.

```ts
const RESOURCE_ACTIONS: readonly ["list", "retrieve", "create", "update", "delete"]
```

`import { RESOURCE_ACTIONS } from '@knit-framework/core/resources/types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/resources.ts#L12)

### RESOURCE_LEVELS

Built-in permission levels; anything else containing a dot is a permission (`blog.add_comment`).

```ts
const RESOURCE_LEVELS: readonly ["public", "authenticated", "staff", "superuser"]
```

`import { RESOURCE_LEVELS } from '@knit-framework/core/resources/types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/resources.ts#L17)

### RESOURCE_RESERVED_PARAMS

Query parameters with a fixed meaning on list endpoints; every other key is a filter.

```ts
const RESOURCE_RESERVED_PARAMS: readonly ["page", "perPage", "q", "sort", "cursor"]
```

`import { RESOURCE_RESERVED_PARAMS } from '@knit-framework/core/resources/types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/resources.ts#L22)

### ResourceAction

One of the five resource actions: `list`, `retrieve`, `create`, `update`, `delete`.

```ts
type ResourceAction = (typeof RESOURCE_ACTIONS)[number];
```

`import { ResourceAction } from '@knit-framework/core/resources/types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/resources.ts#L14)

### ResourceChoice

A `{ value, label }` option returned by `_choices` (same shape as the admin's).

```ts
interface ResourceChoice {
    value: string | number;
    label: string;
}
```

`import { ResourceChoice } from '@knit-framework/core/resources/types'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `value` | `string | number` |  | The foreign key value. |
| `label` | `string` |  | Text shown for the option. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/resources.ts#L120)

### ResourceCursorPage

> **Experimental.** May change in a minor release; the changelog says when it does.

`GET <prefix>/<slug>?cursor=`: one page of serialized rows by cursor. Nothing is counted, so
there is no total; ask for the next page with `?cursor=<next>` until `next` is `null`.

```ts
interface ResourceCursorPage<TItem = Record<string, unknown>> {
    items: TItem[];
    next: string | null;
    perPage: number;
}
```

`import { ResourceCursorPage } from '@knit-framework/core/resources/types'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `items` | `TItem[]` |  | The rows on this page. |
| `next` | `string | null` |  | The cursor of the next page; `null` on the last page. |
| `perPage` | `number` |  | Page size. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/resources.ts#L86)

### ResourceFieldMeta

One form field of a resource: the admin's field metadata plus where FK options come from.

```ts
interface ResourceFieldMeta extends AdminFieldMeta {
    choicesUrl?: string | undefined;
}
```

`import { ResourceFieldMeta } from '@knit-framework/core/resources/types'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `choicesUrl?` | `string | undefined` |  | `GET` URL returning `{ value, label }[]` for relation fields (`?q=`, `?ids=`, `?limit=`). |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/resources.ts#L25)

### resourceFromFormValue

A form widget value → the JSON value sent to the API, or an issue (`undefined` = omit).

```ts
function resourceFromFormValue(field: AdminFieldMeta, value: unknown): {
    value?: unknown;
    issue?: string;
};
```

`import { resourceFromFormValue } from '@knit-framework/core/resources/types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/resources.ts#L228)

### ResourceIndex

`GET <prefix>`: every resource plus the OpenAPI and docs URLs.

```ts
interface ResourceIndex {
    resources: ResourceIndexEntry[];
    openapi: string;
    docs: string;
}
```

`import { ResourceIndex } from '@knit-framework/core/resources/types'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `resources` | `ResourceIndexEntry[]` |  | One entry per registered resource. |
| `openapi` | `string` |  | URL of the OpenAPI document. |
| `docs` | `string` |  | URL of the HTML reference. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/resources.ts#L110)

### ResourceIndexEntry

`GET <prefix>`: the resource index.

```ts
interface ResourceIndexEntry {
    slug: string;
    label: string;
    labelPlural: string;
    url: string;
    schema: string;
}
```

`import { ResourceIndexEntry } from '@knit-framework/core/resources/types'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `slug` | `string` |  | URL segment of the resource. |
| `label` | `string` |  | Singular label. |
| `labelPlural` | `string` |  | Plural label. |
| `url` | `string` |  | URL of the list endpoint. |
| `schema` | `string` |  | URL of the `_schema` endpoint. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/resources.ts#L96)

### ResourceLevel

A built-in permission level: `public`, `authenticated`, `staff` or `superuser`.

```ts
type ResourceLevel = (typeof RESOURCE_LEVELS)[number];
```

`import { ResourceLevel } from '@knit-framework/core/resources/types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/resources.ts#L19)

### ResourcePage

`GET <prefix>/<slug>`: one page of serialized rows.

```ts
interface ResourcePage<TItem = Record<string, unknown>> {
    items: TItem[];
    total: number;
    page: number;
    perPage: number;
    pages: number;
}
```

`import { ResourcePage } from '@knit-framework/core/resources/types'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `items` | `TItem[]` |  | The rows on this page. |
| `total` | `number` |  | Number of matching rows across all pages. |
| `page` | `number` |  | Current page, starting at 1. |
| `perPage` | `number` |  | Page size. |
| `pages` | `number` |  | Number of pages. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/resources.ts#L68)

### resourceParseError

Status, field issues and a human message from an `$fetch` error (422 → `issues`).

```ts
function resourceParseError(error: unknown): {
    status: number;
    issues: ResourceValidationIssue[];
    message: string;
};
```

`import { resourceParseError } from '@knit-framework/core/resources/types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/resources.ts#L261)

### ResourceSchema

`GET <prefix>/<slug>/_schema`: form metadata and the current user's permissions.

```ts
interface ResourceSchema {
    slug: string;
    label: string;
    labelPlural: string;
    primaryKey: string;
    displayField: string;
    fields: ResourceFieldMeta[];
    permissions: Record<ResourceAction, boolean>;
    searchFields: string[];
    filterFields: string[];
    orderingFields: string[];
    ordering: string[];
    perPage: number;
    maxPerPage: number;
    pagination: 'page' | 'cursor';
    endpoints: {
        list: string;
        schema: string;
    };
}
```

`import { ResourceSchema } from '@knit-framework/core/resources/types'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `slug` | `string` |  | URL segment of the resource. |
| `label` | `string` |  | Singular label. |
| `labelPlural` | `string` |  | Plural label. |
| `primaryKey` | `string` |  | Primary key field. |
| `displayField` | `string` |  | Field used to label rows in `_choices`. |
| `fields` | `ResourceFieldMeta[]` |  | Visible fields in order (readonly ones included, flagged `readonly`). |
| `permissions` | `Record<ResourceAction, boolean>` |  | What the current user may do. Row-level rules (functions that look at `ctx.row`) are evaluated without a row here, so treat `update`/`delete` as "possible for some rows". |
| `searchFields` | `string[]` |  | Fields matched by `?q=`. |
| `filterFields` | `string[]` |  | Fields usable as list filters. |
| `orderingFields` | `string[]` |  | Fields allowed in `?sort=`. |
| `ordering` | `string[]` |  | Default order (`-field` for descending). |
| `perPage` | `number` |  | Default page size. |
| `maxPerPage` | `number` |  | Largest `?perPage=` honoured. |
| `pagination` | `'page' | 'cursor'` |  | `page`: numbered pages, and cursor pages with `?cursor=`; `cursor`: cursor pages only. |
| `endpoints` | `{ list: string, schema: string }` |  | Absolute paths of the list endpoint and this schema. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/resources.ts#L31)

### resourceToFormValue

A row value from the API → the value a form widget edits.

```ts
function resourceToFormValue(field: AdminFieldMeta, value: unknown): unknown;
```

`import { resourceToFormValue } from '@knit-framework/core/resources/types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/resources.ts#L208)

### resourceUrl

Joins the prefix and path segments: `resourceUrl('/api/r', 'comments', 3)` → `/api/r/comments/3`.

```ts
function resourceUrl(prefix: string, ...segments: (string | number)[]): string;
```

`import { resourceUrl } from '@knit-framework/core/resources/types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/resources.ts#L131)

### ResourceValidationIssue

One validation problem in a 422 response: `{ path, message }`.

```ts
type ResourceValidationIssue = AdminValidationIssue;
```

`import { ResourceValidationIssue } from '@knit-framework/core/resources/types'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/resources.ts#L128)

## See also

- [API reference](index.md)
