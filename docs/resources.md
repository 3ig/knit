# Public resources and model forms

Knit turns a Drizzle table into a public REST API with one declaration, and turns that API into a
form with one component. One declaration gives you a REST API with permissions; one component turns it into a form:

```ts
// layers/example-blog/server/resources/comments.ts
import { defineResource, isOwner } from '@knit-framework/core/resources'
import { comment } from '../database/schema'

export default defineResource(comment, {
  slug: 'comments',
  fields: ['id', 'postId', 'authorId', 'body', 'approved', 'createdAt'],
  readonlyFields: ['authorId', 'approved', 'createdAt'],
  filterFields: ['postId'],
  permissions: {
    list: 'public',
    create: 'authenticated',
    update: [isOwner('authorId'), 'blog.change_comment'],
    delete: [isOwner('authorId'), 'blog.delete_comment'],
  },
  scope: ctx => (ctx.can('blog.change_comment') ? undefined : { approved: true }),
  beforeCreate: (data, ctx) => ({ ...data, authorId: ctx.user!.id }),
})
```

```vue
<KnitModelForm resource="comments" :initial="{ postId: post.id }" :fields="['body']" @saved="refresh" />
```

That gives you `GET/POST /api/r/comments`, `GET/PATCH/DELETE /api/r/comments/:id`, form metadata,
foreign-key options and an OpenAPI 3.1 document. Every write goes through `useModel(table)`, so the
model's validators, `clean()` and signals run exactly as they do for the admin and your own code.

## Where resources live

Put each resource in **`<layer>/server/resources/<name>.ts`** and export it (default or named; a file
may export several). Knit discovers these files at build time, the same way it finds `admin.ts` and
`server/tasks/*.ts`, and bundles them through the generated `#knit/resources` barrel. A running `pnpm dev` picks up new files by itself. Files are imported by Nitro only (not by `manage`), so they can use
`@knit-framework/core/*` imports; prefer explicit imports over auto-imports.

## Options

| Option | Default | Meaning |
| --- | --- | --- |
| `slug` | table name | URL segment. Letters, digits, `-`, `_`; not `openapi.json`, `docs`, `_schema`, `_choices`. |
| `label`, `labelPlural` | model `verboseName(Plural)` | OpenAPI schema names and messages. |
| `fields` | all | Exposed fields, in order. The primary key is always included. |
| `exclude` | none | Never exposed. |
| `readonlyFields` | none | Exposed, never written from a request body (hooks may still set them). Generated columns and default-valued primary keys are always read-only. |
| `searchFields` | model `searchFields` | ILIKE search for `?q=`. When the model has a [search vector](models.md#search) and the resource exposes every column the vector indexes, `?q=` also matches it, best matches first unless `?sort=` is given. A resource that leaves one of those columns out (`fields`, `exclude`) searches its `searchFields` alone, so a match never tells what a hidden field contains. |
| `filterFields` | none | `?<field>=value` exact match; `__gte`/`__lte` (dates), `__year`/`__month`/`__day`. Other params are ignored. |
| `orderingFields` | every visible scalar field | Allowed in `?sort=`; anything else is a 400. |
| `ordering` | model `ordering`, else `-<pk>` | Default sort. The primary key is always the tiebreaker. |
| `perPage` / `maxPerPage` | model `perPage` or 20 / 100 | Page size and the largest honoured `?perPage=`. |
| `pagination` | `'page'` | `'page'` serves numbered pages and, on request, [cursor pages](#cursor-pagination). `'cursor'` serves cursor pages only and answers `?page=` with a 400, for tables that must never be counted. |
| `rateLimit` | the [settings](security.md#rate-limiting) | `{ max, window }` (seconds) for every request, `{ read, write }` for each kind, or `false` for no limit. |
| `displayField` | name/title/label/email/slug, else pk | Label of a row in `_choices`. |
| `widgets`, `labels`, `help` | inferred | Form metadata overrides (same widgets as the admin). |
| `permissions` | reads `'public'`, writes denied | See below. `pnpm manage check` warns when a resource leaves `list` or `retrieve` to the default, or is public without `fields` or `exclude`: say `'public'` and list the fields, so a column added later is not published by accident. |
| `scope(ctx)` | all rows | Filter (`{ field: value }`, `sql`, or a callback) applied to list, retrieve, update and delete. Rows outside it are 404s. |
| `beforeCreate(data, ctx)` / `beforeUpdate(data, ctx)` | none | Receive the writable fields from the body; return the data to write. Keys they add are written even if read-only. |
| `prefetch(rows, ctx)` | none | Batch-load related data once per response. |
| `serialize(row, ctx, prefetched)` | visible fields | Shape each row. `row` is the full row (excluded fields included). |

`ctx` has `event`, `action`, `session`, `user` (`null` when signed out or banned), `access`,
`can(perm)`, `db` (the request's database), `resource` and, for retrieve/update/delete, `row`.

## Permissions

A model's [row-level policy](permissions.md) applies to every resource on the table, ANDed with the resource's own `scope` and rules below: a resource can narrow further, never widen.

For a model with [soft delete](models.md#soft-delete), rows in the trash are hidden from every resource: not listed, not in `_choices`, and a 404 by id. `DELETE` moves the row to the trash; restoring and deleting for good are done in the admin or with `useModel`.

Each action takes a rule:

| Rule | Allows |
| --- | --- |
| `'public'` | everyone, signed in or not |
| `'authenticated'` | any signed-in (not banned) user |
| `'staff'` | users with role `staff` (and superusers) |
| `'superuser'` | users with role `admin` |
| `'<app>.<codename>'` | users holding that permission (`blog.add_comment`); superusers hold all |
| `(ctx) => boolean \| Promise<boolean>` | your logic; sees `ctx.row` on retrieve/update/delete |
| `[ruleA, ruleB]` | any of them; `allOf(a, b)` for all of them |

Defaults: `list` and `retrieve` are `'public'`; `create`, `update` and `delete` are **denied** until
you configure them. Helpers: `isOwner('authorId')` (row-level, `row.authorId === user.id`), `allOf`,
`anyOf`.

Responses: signed out and denied → **401**; signed in and denied → **403**; outside `scope` → **404**.
Static rules are checked before the row is loaded; rules containing a function are checked after,
with `ctx.row`. `_schema` reports what the current user may do; row-level rules count as "possible"
there for signed-in users.

## Endpoints

The default prefix is **`/api/r`**: short, under `/api/` (so the CSRF guard and JSON errors apply),
and clear of `/api/_admin`, `/api/_knit` and `/api/auth`. Change it in `nuxt.config.ts`:

```ts
export default defineNuxtConfig({
  knitResources: { prefix: '/api/v1', docs: true, title: 'Shop API' },
})
```

| Method and path | What it does |
| --- | --- |
| `GET /api/r` | Index of resources |
| `GET /api/r/openapi.json` | OpenAPI 3.1 document |
| `GET /api/r/docs` | Script-free HTML reference (`docs: false` turns it off) |
| `GET /api/r/<slug>` | `{ items, total, page, perPage, pages }`; `?page`, `?perPage`, `?q`, `?sort`, filters. With `?cursor=`: `{ items, next, perPage }` ([cursor pagination](#cursor-pagination)) |
| `POST /api/r/<slug>` | Create → 201 |
| `GET /api/r/<slug>/<id>` | Retrieve |
| `PATCH /api/r/<slug>/<id>` | Partial update |
| `DELETE /api/r/<slug>/<id>` | Delete → 204 |
| `GET /api/r/<slug>/_schema` | Fields (admin widgets, labels, required, readonly, `choicesUrl`) and permissions |
| `GET /api/r/<slug>/_choices/<field>` | `{ value, label }[]` for a foreign key (`?q`, `?ids`, `?limit`) |

Errors have the admin's shape: `{ statusCode, statusMessage, data?: { issues: [{ path, message }] } }`,
with 422 for validation (zod, field validators, `clean()`, unique/FK constraints, or a
`ValidationError` thrown from a hook).

**Foreign-key choices** are read through the resource that exposes the *target* table: its `list`
permission and its `scope` apply. If no resource exposes the target (e.g. `auth_user`), the field
has no `choicesUrl` and `_choices` returns 404, so a form never leaks rows the visitor can't list.

**CSRF:** state-changing requests that carry the session cookie must be same-origin (`$fetch` from
your pages is). Machine clients without cookies are unaffected.

**Scripts and other servers** authenticate with an [API token](api-tokens.md):
`Authorization: Bearer knit_…`. Writes are [rate limited](security.md#rate-limiting) per caller
(120 a minute unless the resource sets `rateLimit`); a refused request is a 429 with `Retry-After`.

## Cursor pagination

A numbered page costs two queries: the rows, and a `count(*)` of everything that matches. On a
large table the count is the slow one, and a high page number makes the database walk past every
row before it. A cursor page does neither: it asks for "the rows after this one".

```http
GET /api/r/posts?cursor=&perPage=20          → { "items": [...], "next": "eyJ2…", "perPage": 20 }
GET /api/r/posts?cursor=eyJ2…&perPage=20     → { "items": [...], "next": null, "perPage": 20 }
```

Send `cursor` empty for the first page, then each page's `next`; `next` is `null` on the last
page. `?q`, `?sort` and the filters work as usual, and must stay the same while you walk. There is
no `total` and no way to jump to page 7.

- The cursor is opaque: it holds the sort values of the last row. A cursor that was edited, or
  that belongs to another sort, is a 400.
- Rows are ordered by the list's sort, then the primary key, so no row is skipped or repeated when
  rows are added or removed while you page.
- With `?q=` on a resource with a search vector, cursor pages are ordered by the resource's
  `ordering` (or `?sort=`), not by best match.
- For speed, index the columns you sort by: `index().on(t.publishedAt, t.id)`.

## OpenAPI

`/api/r/openapi.json` is generated from the registered resources: one tag per resource, list
parameters (search, filters, sort, pagination), `<Label>`, `<Label>Create`, `<Label>Update` and
`<Label>Page` schemas from drizzle-zod (the same schemas `useModel` validates with) via zod 4's
`toJSONSchema`, `<Label>CursorPage` for cursor pages, `StoredFile` for file fields, shared error
responses (429 on rate-limited operations), a `cookieAuth` security scheme (and `bearerAuth` when
[API tokens](api-tokens.md) are on), and `x-knit-permission` on each operation. Feed it to an SDK generator
(`openapi-typescript`, `orval`, …) or to an agent. When a resource has `serialize`, its output schema
lists the default fields and allows extra properties.

Routes you write with [`defineEndpoint()`](endpoints.md) are in the same document, with their
permission, parameters, body and response schemas.

## Client: `useResource`

```ts
const comments = useResource('comments')   // typed from the slug: no generic, no schema import

// Reactive list (useFetch): changing page/q/sort/filters refetches; SSR forwards cookies.
const { items, total, pages, page, q, sort, pending, refresh } = comments.list({
  filters: () => ({ postId: post.value?.id }),
  perPage: 20,
})

await comments.get(3)
await comments.create({ postId: 3, body: 'Nice!' })
await comments.update(3, { body: 'Nicer!' })
await comments.remove(3)
await comments.schema()            // _schema
await comments.choices('postId')   // _choices/postId
```

For a "load more" button or infinite scroll, `infinite()` pages by [cursor](#cursor-pagination):

```vue
<script setup lang="ts">
const { items, hasMore, loadMore, loadingMore, q, sort } = useResource('posts').infinite({ perPage: 10 })
</script>

<template>
  <article v-for="post in items" :key="post.id">{{ post.title }}</article>
  <UButton v-if="hasMore" label="Load more" :loading="loadingMore" @click="loadMore()" />
</template>
```

The first rows render on the server; `loadMore()` appends the next ones; changing `q`, `sort` or
the filters starts over. There is no `total`. `fetchCursorPage({ cursor, perPage })` fetches one
cursor page without the reactive wrapper. The example dashboard (`/dashboard`) has a list like this.

The slug types the client. Rows are what the resource's `serialize()` returns (or the table row),
as JSON (`Date` becomes `string`); `create`/`update` take the table's insert type; `filters` keys
are limited to the resource's `filterFields`; an unknown slug (`useResource('nope')`) is a compile
error. `Knit.Resources['comments']['row']` names the row type, and `<KnitModelForm resource="…">`
autocompletes slugs. The explicit form `useResource<typeof table, Extra>('slug')` still works, for
example with a slug held in a variable. Errors are `$fetch` errors; `resourceParseError(e)` (from
`#knit/resources-types`) returns `{ status, issues, message }`.

## `<KnitModelForm>`

| Prop | Meaning |
| --- | --- |
| `resource` | Slug. |
| `id` | Edit this row (PATCH); omit to create (POST). |
| `initial` | Initial values. Writable keys that aren't shown are still sent (hidden fields, e.g. `postId`). |
| `fields` | Fields to show, in order. Default: every writable field. |
| `show-readonly` | When editing, show read-only fields disabled. |
| `reset-on-save` | Clear after a create (default `true`). |
| `cancelable` | Show a cancel button (`@cancel`). |
| `placeholders`, `hide-labels` | Presentation. |
| `labels`, `input-labels` | UI strings (`create`, `save`, `cancel`, `loading`, `error`, `forbidden`; and the field input's). Pass translated strings here. |

Events: `saved(row, created)`, `error(issues, message)`, `cancel`. Slots: `field-<key>` (override a
field: `{ field, value, update, error, disabled }`), `actions` (`{ saving, isEdit, submit }`),
`forbidden` (shown when `_schema` says the user may not create/update). The form maps 422 issues
onto the matching fields; issues for hidden or unknown fields appear in an alert above the form.
It uses Nuxt UI components and semantic colors, so light and dark mode both work.

```vue
<KnitModelForm resource="posts" :id="post.id" :fields="['title', 'body', 'categoryId']">
  <template #field-body="{ value, update, error }">
    <MyMarkdownEditor :model-value="String(value ?? '')" :error="error" @update:model-value="update" />
  </template>
</KnitModelForm>
```

`<KnitFieldInput :field :choices-url>` is the generic input underneath: it renders every admin widget
(text, textarea, number, boolean, datetime, date, select, relation, rawId, json, file via
`<KnitFileInput>`) and loads relation options from any `{ value, label }[]` endpoint.

## Testing

Unit-test resource logic without HTTP: `listResource`, `createResource`, `updateResource`,
`resourceSchema`, `resourceChoices` and `checkRule` take a `ResourceContext`, so build one with a
test database (see `packages/core/test/unit/resources.test.ts`). Test HTTP behaviour with
`createTestClient` (see `packages/core/test/e2e/resources.test.ts`).

Coming from Django? See the [mapping](coming-from-django.md#apis-and-forms).
