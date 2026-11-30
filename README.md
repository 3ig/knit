# Knit

**A batteries-included, Django-inspired meta-framework for TypeScript.**
Apps, models, an auto-generated admin, and a `manage` CLI, built on Nuxt 4, Nitro, Drizzle ORM, BetterAuth and Nuxt UI.

```bash
pnpm dlx giget@latest gh:3ig/knit my-app && cd my-app
pnpm install
pnpm dev                     # → open http://localhost:3000/admin
```

That's all. On first run, Knit creates the database and applies migrations, and `/admin` asks you to create the first admin account. No Docker, no database server, no `.env` file: Knit ships with **PGlite**, which is real Postgres compiled to WASM and stored in `apps/web/.data/pglite`.

---

## Why Knit

| You know this from Django | In Knit |
| --- | --- |
| `startapp blog` → `blog/` | `pnpm manage startapp blog` creates a **Nuxt layer** in `layers/blog` |
| `INSTALLED_APPS` | `extends: [...]` in `apps/web/nuxt.config.ts` |
| `models.py`, `FileField` | `server/database/schema.ts` (plain Drizzle tables), `fileColumn()` |
| `makemigrations` / `migrate` / `showmigrations` / `sqlmigrate` | `pnpm manage makemigrations` / `migrate` / `showmigrations` / `sqlmigrate` |
| `Model.objects`, `save()`, `full_clean()` | `useModel(table)`: validated `create` / `update`, `get`, `find`, `paginate`… |
| `class Meta`, `validators=`, `clean()` | `defineModelMeta(table, { ordering, validators, clean })` |
| `pre_save` / `post_save` / `pre_delete` / `post_delete` | `signals.preSave.connect(table, handler)` … |
| `DATABASES` (sqlite3 → postgresql) | PGlite by default; `DATABASE_URL=postgres://…` for a Postgres server |
| `dumpdata` / `loaddata` / `flush`, data seeding | `pnpm manage dumpdata` / `loaddata` / `flush` / `seed` |
| `shell` / `dbshell` / `inspectdb` / `check [--deploy]` | `pnpm manage shell` / `dbshell` / `inspectdb` / `check [--deploy]` |
| Django REST Framework `ModelViewSet`, serializers, `ModelForm` | `defineResource(table, { permissions, scope, serialize })` → `/api/r/<slug>` + OpenAPI; `<KnitModelForm resource>`, `useResource()` |
| `<app>/management/commands/*.py` | `<layer>/commands/*.ts` with `defineManageCommand()` |
| `admin.py` + `admin.site.register` | `admin.ts` + `registerAdminModel(table, { ... })` |
| `list_display`, `list_filter`, `date_hierarchy`, `actions`, `fieldsets`, `inlines`, `list_editable`, `raw_id_fields`, `filter_horizontal`, `view_on_site` | Same options in camelCase (`listFilter`, `dateHierarchy`, …) |
| Admin `LogEntry` / object history | `admin_log_entry`, "Recent actions" and per-object History pages |
| `createsuperuser` / `changepassword` | `pnpm manage createsuperuser` / `changepassword` (or the `/admin/setup` wizard) |
| `request.user`, `@login_required` | `requireAuth(event)`, `definePageMeta({ middleware: 'auth' })` |
| `is_staff` / `is_superuser`, `@staff_member_required` | Roles `staff` / `admin`, `requireStaff(event)`, `requireSuperuser(event)` |
| `Group`, `Permission`, `user.has_perm()`, `@permission_required` | `hasPerm(user, 'blog.change_post')`, `requirePermission(event, perm)`, `useAuth().can(perm)` |
| `django.contrib.auth.urls` (login, signup, password reset…) | `/accounts/*` pages |
| `send_mail`, `MAILERS`, `sendtestemail` | `sendMail()`, `NUXT_MAIL_*`, `pnpm manage sendtestemail` |
| Tasks framework (6.0), cron | `defineTask()`, `enqueue()`, `pnpm manage worker` / `runtask`, `schedule: '0 * * * *'` |
| Cache framework | `cached(key, fn, { ttl })`, `useCache()`, `pnpm manage clearcache` |
| Messages framework | `flash(event, { type, title })` → toast on the next page |
| `SecurityMiddleware`, CSRF, clickjacking, CSP (6.0) | Built in: Origin/`Sec-Fetch-Site` CSRF guard, security headers, per-request CSP nonces |
| Sitemaps, syndication feeds, `humanize` | `defineSitemap()`, `defineFeed()`, `naturaltime()` / `intcomma()` / … |
| `TestCase`, test client, `manage.py test` | `createTestDatabase()`, `createTestClient()`, `defineFactory()`, `pnpm test` |
| URLs, views, templates, middleware, static files | Nuxt: file-based pages and API routes, Vue components, route/server middleware, `public/` |

What you get:
- **One typed database for the whole project.** Every layer's schema is merged into a single `useDB()`, so relational queries across apps are fully typed.
- **A real admin.** It reads your Drizzle tables and builds list views, forms, validation (drizzle-zod), foreign-key pickers and REST endpoints from them. Superusers see everything; staff see what their groups and permissions allow.
- **Auth that's already wired.** BetterAuth with email/password, email verification, password reset, rate limiting, sessions and the admin plugin (roles, bans, impersonation), plus Django-style groups and permissions and ready-made `/accounts/*` pages.
- **Email.** `sendMail()` with console (dev), SMTP and in-memory mailers.
- **The rest of the batteries.** Background tasks with a worker and cron, cache, flash messages, file uploads (local disk or S3), sitemaps and feeds, security headers with CSRF and CSP, and a test framework with factories.
- **Built for agents.** The repo includes `AGENTS.md` and MCP servers for Nuxt, Nuxt UI and BetterAuth. Strict types throughout mean mistakes fail at compile time.

## Requirements

- Node.js 22+ (developed on Node 26)
- pnpm 10+ (developed on pnpm 12)

## Quick start

```bash
pnpm dlx giget@latest gh:3ig/knit my-app   # or: git clone https://github.com/3ig/knit.git my-app
cd my-app
pnpm install                               # ~5 s; also generates types for every layer
pnpm dev
```

1. The terminal prints `Knit admin → http://localhost:3000/admin`.
2. Open it. Knit has already applied pending migrations (in development, `pnpm dev` does this automatically).
3. Create your admin account in the **first-run wizard**. You're signed in straight away. The wizard turns itself off for good once an admin exists, and it is disabled in production by default.

Prefer the terminal? `pnpm manage createsuperuser` does the same thing. To check that everything is wired up, run `pnpm check`.

> **One process at a time.** PGlite is an embedded, single-process database. Stop `pnpm dev` before running `pnpm manage …` commands that touch the database. Knit holds a lock file and tells you if you forget.

## Project layout

```
knit/
├── apps/web/                  # Your project (the "site"); extends core + your layers
│   ├── app/                   # Nuxt 4 app directory (pages, components, app.vue)
│   ├── server/database/migrations/   # Generated SQL migrations (commit these)
│   └── .data/pglite/          # Local database (gitignored)
├── layers/                    # Your apps; one Nuxt layer each
│   └── example-blog/
│       ├── nuxt.config.ts
│       ├── admin.ts           # Admin registrations
│       └── server/
│           ├── database/schema.ts   # Models
│           └── api/blog/posts.get.ts
├── packages/core/             # @framework/core: kernel, auth, admin (a Nuxt layer)
└── packages/cli/              # @framework/cli: the `manage` command
```

## Your first app

```bash
pnpm manage startapp shop
```

This creates `layers/shop/` with a starter model and admin registration. It also adds the layer to `extends` in `apps/web/nuxt.config.ts` and runs `pnpm install`. Pass `--no-install` to skip both steps.

### 1. Define models: `layers/shop/server/database/schema.ts`

```ts
import { relations } from 'drizzle-orm'
import { boolean, integer, numeric, pgTable, serial, text, timestamp, varchar } from 'drizzle-orm/pg-core'
import { user } from '@framework/core/schema'

export const product = pgTable('shop_product', {
  id: serial('id').primaryKey(),
  name: varchar('name', { length: 200 }).notNull(),
  slug: varchar('slug', { length: 220 }).notNull().unique(),
  description: text('description'),
  price: numeric('price', { precision: 10, scale: 2 }).notNull(),
  inStock: boolean('in_stock').notNull().default(true),
  createdById: text('created_by_id').references(() => user.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})
```

**Conventions:**
- Prefix table names with the app label (`shop_product`), like Django's `<app>_<model>`. The prefix becomes the model's group in the admin sidebar.
- Use explicit `snake_case` column names.
- To reference another app's table, import it, e.g. `user` from `@framework/core/schema`.

### 2. Migrate

```bash
pnpm manage makemigrations --name add_products
pnpm manage migrate          # optional in development: `pnpm dev` applies pending migrations at startup
```

### 3. Register it in the admin: `layers/shop/admin.ts`

```ts
import { registerAdminModel } from '@framework/core/admin'
import { product } from './server/database/schema'

registerAdminModel(product, {
  icon: 'i-lucide-package',
  listDisplay: ['name', 'price', 'inStock', 'createdAt'],
  searchFields: ['name', 'slug', 'description'],
  ordering: ['-createdAt'],
  prepopulatedFields: { slug: 'name' },
  readonlyFields: ['createdAt'],
  help: { price: 'Gross price in EUR.' },
})
```

Restart `pnpm dev` after adding a **new** `admin.ts` file. Admin files are found when the server starts.

### 4. Query it: `layers/shop/server/api/products.get.ts`

```ts
import { eq } from 'drizzle-orm'

export default defineEventHandler(async () => {
  return useDB().query.product.findMany({
    where: eq(tables.product.inStock, true),
    with: { createdBy: true },     // requires a `relations()` definition
  })
})
```

`useDB()` and `tables` are auto-imported, and both are typed with every layer's schema.

### 5. Validate and save through the model service

`useModel(table)` is Knit's `Model.objects` plus `save()` / `delete()` / `full_clean()`. Every write is validated
(drizzle-zod from the table, then your field validators and `clean()`), fires signals, and runs in a transaction.

```ts
// layers/shop/server/database/schema.ts (below the tables; the server and `manage` both load this file)
import { defineModelMeta, signals, ValidationError } from '@framework/core/models'

defineModelMeta(product, {
  verboseName: 'product',            // default: table name without the app prefix
  verboseNamePlural: 'products',
  ordering: ['-createdAt'],          // default order for find() / paginate()
  validators: {
    slug: [v => (v !== undefined && !/^[a-z0-9-]+$/.test(v) ? 'Lowercase letters, digits and hyphens.' : undefined)],
  },
  clean(row) {                       // whole-row rules; on update `row` is the stored row + changes
    if (row.inStock && Number(row.price) <= 0) throw new ValidationError({ price: 'Must be positive.' })
    // return { field: value } to normalise values before saving
  },
})

signals.postSave.connect(product, async ({ instance, created, db }) => {
  // runs inside the write's transaction: use `db`, and throw to roll the write back
})
```

```ts
// any server route: useModel, signals and ValidationError are auto-imported
const products = useModel(tables.product)

await products.create({ name: 'Mug', slug: 'mug', price: '9.50' })   // → row, or throws ValidationError
await products.createFromInput(await readBody(event))                 // untrusted JSON: strings coerced
await products.update(id, { inStock: false })
await products.get(id)                       // or get({ slug: 'mug' }); throws DoesNotExistError (404)
await products.first({ where: { inStock: true } })
await products.find({ where: { inStock: true }, orderBy: ['-price', 'name'], limit: 10 })
await products.filter({ where: t => ilike(t.name, '%mug%') })   // SQL or a callback (ilike from drizzle-orm)
await products.count({ inStock: true }); await products.exists({ slug: 'mug' })
await products.paginate({ where: { inStock: true } }, { page: 2, perPage: 20 })
// → { items, total, page, perPage, pages }
await products.delete(id); await products.bulkDelete([1, 2, 3]); await products.bulkDelete({ inStock: false })
```

| API | Notes |
| --- | --- |
| `where` | `{ field: value }` (AND; `null` → `IS NULL`, array → `IN`), a Drizzle `SQL`, or `(columns) => SQL` |
| `orderBy` | `'field'`, `'-field'` (descending) or `SQL`, single or array. Default: the `ordering` meta |
| `ValidationError` | `issues: { path, message }[]` (`path` is the field key, `''` for row-level). Unique, foreign-key and not-null violations become field issues too. Thrown from a route it becomes a **422** with `data.issues`, the same shape as the admin API |
| `DoesNotExistError` / `MultipleObjectsReturnedError` | 404 / 409 when thrown from a route |
| `{ fields: [...] }` | Write option: only these keys may be written (others are dropped), like the admin's readonly handling |
| `useModel(table, { db: tx })` | Run inside your own transaction |
| Signals | `preSave` (`instance` = values about to be written, mutable), `postSave` (the stored row), `preDelete`, `postDelete`. Each gets `{ table, instance, created, db }`; `connect()` returns a disconnect function |

On update, field validators run for the fields being changed and `clean()` sees the whole merged row. Outside Nitro
(seeds, custom commands, `manage shell`), import from `@framework/core/models`. `manage` binds its database, so
`useModel(table)` works there too; inside a command or seed you can also pass `{ db }` explicitly.

## The admin

The admin lives at `/admin`. It reads each registered table with `getTableConfig` and builds the UI from it.

| Column type | Form widget |
| --- | --- |
| `varchar`, short `text` | Input |
| `text` named like `body`, `description`, `notes`… | Textarea |
| `boolean` | Switch |
| `integer`, `serial`, `real`… | Number input |
| `timestamp` / `date` | Date-time / date picker |
| `pgEnum` / `text({ enum })` | Select |
| `json` / `jsonb` | JSON textarea |
| Foreign key | Searchable select, with options loaded from the server (`rawIdFields`: id input + lookup) |

### `registerAdminModel(table, config)`

Field names are type-checked against the table, so an unknown field fails to compile.

| Option | Django equivalent | Description |
| --- | --- | --- |
| `slug` | — | URL segment (`/admin/<slug>`). Default: the SQL table name. |
| `label`, `labelPlural` | `verbose_name(_plural)` | Human names. Default: from the table name. |
| `group` | app label | Sidebar section. Default: the table-name prefix. |
| `icon` | — | Iconify name, e.g. `i-lucide-file-text`. |
| `listDisplay` | `list_display` | Columns in the list view. |
| `searchFields` | `search_fields` | Fields matched case-insensitively by the search box. |
| `ordering` | `ordering` | Default sort, e.g. `['-createdAt']`. |
| `readonlyFields` | `readonly_fields` | Shown but never writable. Enforced on the server. |
| `exclude` | `exclude` | Hidden from the list, forms and API. |
| `displayField` | `__str__` | How a row is labelled, e.g. in foreign-key selects. |
| `perPage` | `list_per_page` | Page size (default 25). |
| `widgets` | `formfield_overrides` | Override the inferred widget per field. |
| `help` | `help_text` | Help text under each form field. |
| `prepopulatedFields` | `prepopulated_fields` | Slug autofill, e.g. `{ slug: 'title' }`. |
| `permissions` | `has_*_permission` | `{ create, update, delete }`. All default to `true`. Turns an action off for everyone, superusers included. |
| `customPermissions` | `Meta.permissions` | Extra permissions, e.g. `['publish_post', { codename: 'feature_post', name: 'Can feature posts' }]` → `blog.publish_post`. |
| `permissions` | `has_*_permission` | `{ create, update, delete }`. All default to `true`. |
| `fields` | `fields` | Form field order. Listed fields come first, the rest follow in table order. |
| `fieldsets` | `fieldsets` | `[{ title, description?, fields, collapsible?, collapsed? }]`: form sections. Fields not listed are left out of the form. |
| `listFilter` | `list_filter` | Filter bar for boolean, enum, foreign-key (options from `_choices`), text (distinct values) and date (presets or a custom range) fields. Active filters show as chips and live in the URL (`?f.published=true&f.publishedAt__gte=2026-01-01`). |
| `dateHierarchy` | `date_hierarchy` | A date/timestamp field for the year → month → day drill-down bar (`?f.<field>__year=2026&…__month=11`). |
| `listEditable` | `list_editable` | Boolean, text, number and enum columns edited in place in the list. Each change is saved immediately (`PATCH`). The first column stays a link. |
| `actions` | `actions` | `[{ name, label, icon?, confirm?, color?, handler({ ids, db, user }) => ({ message? }) }]`: bulk actions in the list's **Actions** menu. Throw `AdminActionError` to show a message. |
| `objectActions` | object tools | Buttons on the change form for one row: `{ name, label, icon?, color?, confirm?, inputs?, visible?(row), handler({ id, row, db, user, input, auth, headers, responseHeaders }) => ({ message?, redirect? }) }`. `inputs` are asked for in a modal. |
| `inlines` | `inlines` (`TabularInline`) | `[tabularInline(childTable, { fkField, fields?, extra?, label? })]`: child rows edited on the parent's change form (add, edit, delete), validated before and saved after the parent. |
| `manyToMany` | `ManyToManyField` + `filter_horizontal` | `[manyToMany(joinTable, { sourceField, targetField, target, label?, help? })]`: a searchable multi-select on the change form. `target` must be registered. |
| `viewOnSite` | `view_on_site` | `(row) => url \| null`: adds **View on site** to the change form and the row menu. |
| `rawIdFields` | `raw_id_fields` | Foreign keys edited as a plain id input with a lookup popover and the current row's label. |
| `autocompleteFields` | `autocomplete_fields` | Foreign keys with a searchable select. This is already the default for every foreign key. |

```ts
// layers/example-blog/admin.ts (excerpt)
registerAdminModel(post, {
  listFilter: ['published', 'categoryId', 'authorId', 'publishedAt'],
  dateHierarchy: 'publishedAt',
  listEditable: ['published'],
  fieldsets: [
    { title: 'Content', fields: ['title', 'slug', 'body'] },
    { title: 'Advanced', fields: ['authorId'], collapsed: true },
  ],
  manyToMany: [manyToMany(postTag, { sourceField: 'postId', targetField: 'tagId', target: tag })],
  viewOnSite: row => (row.published ? `/blog/${row.slug}` : null),
  actions: [{
    name: 'publish',
    label: 'Publish selected',
    async handler({ ids, db }) {
      await db.update(post).set({ published: true }).where(inArray(post.id, ids.map(Number)))
      return { message: `Published ${ids.length} posts` }
    },
  }],
})
registerAdminModel(category, {
  inlines: [tabularInline(post, { fkField: 'categoryId', fields: ['title', 'slug', 'published'], extra: 1 })],
})
```

### History

Every admin write (create, change, delete, bulk delete, inline and many-to-many saves, actions) is recorded in `admin_log_entry` (Django's `LogEntry`): who, when, which object, and a JSON change message with the changed fields. The dashboard shows **Recent actions**, each change form links to its object's **History** page, and **Log entries** (under Administration) is a read-only, filterable list of all of it.

### Users

The users change form has buttons backed by BetterAuth's admin plugin: **Set password** (`setUserPassword`), **Ban** with a reason and an optional expiry, **Unban**, **Sign out everywhere** (`revokeUserSessions`) and **Impersonate** (`impersonateUser`). While impersonating, core's default layout and the admin login page show a banner with **Stop impersonating**. If your app overrides `layouts/default.vue`, render `<AdminImpersonationBanner />` in it.

### REST API

Every registered model gets these endpoints. They require admin access (a superuser, or staff with any permission) plus the model permission for the method: `GET` needs `view` (or `change`), `POST` needs `add`, `PATCH` needs `change`, `DELETE` needs `delete`. Staff without `view` get **403**, and models they can't view are left out of `GET /api/_admin`. In `GET /api/_admin` and `_meta`, `permissions` reflect the current user and `access` holds `{ view, add, change, delete }`.

| Method & path | Purpose |
| --- | --- |
| `GET /api/_admin` | Models grouped by app, with row counts |
| `GET /api/_admin/:model/_meta` | Field metadata (drives the UI) |
| `GET /api/_admin/:model?page&perPage&q&sort` | Paginated, searchable, sortable list |
| `POST /api/_admin/:model` | Create (validated with drizzle-zod) |
| `GET /api/_admin/:model/:id` | Read one row |
| `PATCH /api/_admin/:model/:id` | Update the fields you send |
| `DELETE /api/_admin/:model/:id` | Delete one row |
| `DELETE /api/_admin/:model` with body `{ ids }` | Bulk delete |
| `GET /api/_admin/:model/_choices?q&ids` | `{ value, label }` options for foreign-key selects |
| `GET /api/_admin/:model/_values?field` | Distinct values for a text `listFilter` |
| `GET /api/_admin/:model/_export?format=csv\|json&q&sort&f.*` | The current filtered list as a CSV or JSON download |
| `POST /api/_admin/:model/_actions/:action` with body `{ ids }` | Run a bulk action |
| `GET /api/_admin/:model/:id/_form` | Change-form extras: inline rows, M2M ids, available object actions, site URL |
| `POST /api/_admin/:model/_validate_related` | Validate inline rows before the parent is saved |
| `PUT /api/_admin/:model/:id/_related` | Save inline rows and many-to-many selections |
| `POST /api/_admin/:model/:id/_object_actions/:action` with body `{ input }` | Run an object action |
| `GET /api/_admin/:model/:id/history` | The object's history |
| `GET /api/_admin/_log?limit&model` | Recent actions across all models |

Validation errors return **422** with `data.issues: [{ path, message }]`. Unique and foreign-key violations are reported against the offending field.

### Branding

Override these in your app's `app/app.config.ts`:

```ts
export default defineAppConfig({
  knit: { admin: { title: 'Acme Admin', icon: 'i-lucide-rocket', siteUrl: '/' } },
  ui: { colors: { primary: 'emerald', neutral: 'slate' } },
})
```

## Public APIs and forms

The admin is for staff. For your visitors, `defineResource()` publishes a table as a REST API (Django REST Framework's `ModelViewSet`) and `<KnitModelForm>` renders a form for it (Django's `ModelForm`). Put resources in `<layer>/server/resources/*.ts`:

```ts
// layers/example-blog/server/resources/comments.ts (excerpt)
export default defineResource(comment, {
  slug: 'comments',
  readonlyFields: ['authorId', 'approved', 'createdAt', 'updatedAt'],
  filterFields: ['postId'],
  permissions: { list: 'public', create: 'authenticated', update: [isOwner('authorId'), 'blog.change_comment'] },
  scope: ctx => (ctx.can('blog.change_comment') ? undefined : { approved: true }),
  beforeCreate: (data, ctx) => ({ ...data, authorId: ctx.user!.id }),
})
```

```vue
<KnitModelForm resource="comments" :initial="{ postId: post.id }" :fields="['body']" @saved="refresh" />
```

- Endpoints under `/api/r/<slug>`: list (`?page`, `?perPage`, `?q`, `?sort`, filters), create, retrieve, `PATCH`, `DELETE`, plus `_schema` (form metadata) and `_choices/<field>` (foreign-key options, read through the target table's resource).
- Permissions per action: `'public'`, `'authenticated'`, `'staff'`, `'superuser'`, `'blog.add_comment'`, or a function that can look at the row. Writes are denied until you allow them.
- Writes go through `useModel`, so validators, `clean()` and signals apply; errors use the same 422 `data.issues` shape as the admin.
- **OpenAPI 3.1** at `/api/r/openapi.json` (schemas from drizzle-zod) and a reference page at `/api/r/docs`.
- `useResource<typeof comment>('comments')` gives typed, reactive `list()` plus `get`/`create`/`update`/`remove`.

The blog's `/blog/[slug]` page shows comments built this way. Full guide: [docs/resources.md](docs/resources.md).

## Auth

BetterAuth is mounted at `/api/auth/*` with email/password sign-in, email verification, password reset, rate limiting and the `admin()` plugin.

### Users, staff and superusers

| Role (`auth_user.role`) | Django | Can do |
| --- | --- | --- |
| `admin` | `is_superuser` | Everything. Implicitly holds every permission. |
| `staff` | `is_staff` | Enter `/admin`, limited to their permissions (needs at least one). |
| anything else (`user`) | — | Use the site; permissions still apply to your own checks. |

Banned users (Django: `is_active = False`) have no permissions at all. Set staff/superuser status, groups and per-user permissions at **`/admin/auth/users`**.

**Server** (auto-imported in any layer's `server/`):

```ts
export default defineEventHandler(async (event) => {
  const session = await requireAuth(event)      // 401 if signed out, 403 if banned
  // await requireSuperuser(event)              // 403 unless role "admin" (alias: requireAdmin)
  // await requireStaff(event)                  // 403 unless staff or superuser
  // await requireAdminAccess(event)            // superuser, or staff with any permission
  // await requirePermission(event, 'blog.publish_post')   // 403 without the permission
  // await getAuthSession(event)                // session or null, cached per request
  // session.access                             // { isSuperuser, isStaff, permissions: string[] }
  // useServerAuth().api.listUsers({ ... })     // full BetterAuth server API
  return { hello: session.user.name }
})
```

**Client** (auto-imported composable):

```vue
<script setup lang="ts">
const {
  user, loggedIn, isSuperuser, isStaff, canAccessAdmin, permissions, can,
  signIn, signUp, signOut, requestPasswordReset, resetPassword, changePassword,
  sendVerificationEmail, verifyEmail, updateProfile, fetchSession, client,
} = useAuth()
await fetchSession()
</script>

<template>
  <UButton v-if="can('blog.publish_post')" label="Publish" />
</template>
```

`client` is the full BetterAuth Vue client, including `client.admin.*`. `isAdmin` means superuser. `can()` is for the UI only; the server always enforces.

**Route middleware:** `definePageMeta({ middleware: 'auth' })` sends signed-out visitors to `/accounts/login?redirect=…` (Django: `@login_required`); `middleware: 'guest'` sends signed-in users away from pages such as login.

### Groups & permissions

Like `django.contrib.auth`, permissions are addressed as `<app>.<codename>`, where the app is the table-name prefix (`blog_post` → app `blog`, model `post`, so `blog.change_post`). At startup, Knit creates `view`, `add`, `change` and `delete` permissions for every registered admin model, plus each model's `customPermissions` (Django's post_migrate `create_permissions`). Permissions are granted to **groups** (`auth_group`, `auth_group_permissions`), groups to users (`auth_user_groups`), or directly to users (`auth_user_permissions`).

Manage them at **`/admin/auth`**: a permission matrix per group (`/admin/auth/groups/:id`) and per user (`/admin/auth/users/:id`). Groups are also a regular admin model. Non-superusers can only grant permissions they hold themselves, and only superusers can change superusers.

```ts
// layers/blog/admin.ts
registerAdminModel(post, { customPermissions: ['publish_post'] })

// layers/blog/server/api/posts/[id]/publish.post.ts
export default defineEventHandler(async (event) => {
  await requirePermission(event, 'blog.publish_post')
  // …
})

// anywhere on the server: with a session (no query) or any user row (queries the database)
await hasPerm(session, 'blog.change_post')
await hasPerms(user, ['blog.view_post', 'blog.change_post'])
```

Framework-agnostic helpers (for scripts and the CLI) live in `@framework/core/permissions`: `syncPermissions`, `resolveAccess`, `userHasPerm`, `userHasPerms`, `setGroupPermissions`, `setUserGroups`, `setUserPermissions`, `addUserToGroup`, `removeUserFromGroup`, `permissionIds`.

### Account pages

With `knit.accounts.enabled` (the default), Knit serves Django's auth views, built with `UAuthForm`:

| Page | Purpose |
| --- | --- |
| `/accounts/login`, `/accounts/signup`, `/accounts/logout` | Sign in (offers "resend verification" when needed), sign up, sign out |
| `/accounts/password-reset` → email → `/accounts/password-reset/confirm?token=…` | Forgotten password |
| `/accounts/password` | Change password (optionally signing out other sessions) |
| `/accounts/verify-email` | Landing page for the verification link; resend a link |
| `/accounts/profile` | Name, verification status, permissions, links |

```ts
// app/app.config.ts
export default defineAppConfig({
  knit: { accounts: { enabled: true, loginRedirect: '/accounts/profile', logoutRedirect: '/', allowSignup: true } },
})
```

Sign-up sends a verification email. Set `NUXT_BETTER_AUTH_REQUIRE_EMAIL_VERIFICATION=true` to block sign-in until the address is verified. `allowSignup: false` also disables BetterAuth's sign-up endpoint. Rate limiting is on: 100 requests a minute per IP, 3 per 10 s on sign-in, sign-up and change-password, and 3 a minute for password-reset and verification emails.

## Email

Like Django's `django.core.mail` with the 6.1 `MAILERS` setting:

```ts
import { defineMailTemplate, sendMail } from '@framework/core/mail'

await sendMail({ to: 'ada@example.com', subject: 'Hi', text: 'Hello!', html: '<p>Hello!</p>' })

const welcome = defineMailTemplate<{ name: string }>({
  subject: p => `Welcome, ${p.name}`,
  text: p => `Hi ${p.name}, thanks for signing up.`,
})
await welcome.send('ada@example.com', { name: 'Ada' })
```

| Mailer | When | What it does |
| --- | --- | --- |
| `console` | Default when `NUXT_MAIL_URL` is empty | Pretty-prints the message (headers, text, links) to the terminal |
| `smtp` | Default when `NUXT_MAIL_URL` is set | Sends with nodemailer, e.g. `smtp://user:pass@smtp.example.com:587` |
| `memory` | `NUXT_MAIL_MAILER=memory` | Appends to an in-process outbox: `getOutbox()`, `clearOutbox()` |

For more named mailers, call `configureMail({ defaultFrom, mailers: { default: {...}, bulk: { backend: 'smtp', url } } })` from a Nitro plugin, then `sendMail(message, { using: 'bulk' })`. A `{ backend: 'custom', send }` mailer plugs in any provider API. Check the setup with `pnpm manage sendtestemail you@example.com`.

## Security

Knit ships Django's `SecurityMiddleware`, CSRF protection, clickjacking protection and the Django 6.0 CSP middleware, on by default and configured through `runtimeConfig.knit.security` (`NUXT_KNIT_SECURITY_*`, see `apps/web/.env.example`).

- **Headers on every response:** `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin`, `X-Frame-Options: DENY` (`SAMEORIGIN` in dev, so Nuxt DevTools works), `Cross-Origin-Opener-Policy: same-origin`, and `Strict-Transport-Security` for HTTPS requests in production. Behind a TLS-terminating proxy, set `NUXT_KNIT_SECURITY_TRUST_PROXY=true`.
- **Content-Security-Policy with per-request nonces:** every `<script>`, `<style>` and preload `<link>` that Nuxt renders gets the nonce, including the payload, the color-mode script and streamed chunks. Scripts are limited to `'self'` plus the nonce. Dev also allows `'unsafe-eval'` and websockets for Vite. Add sources with `NUXT_KNIT_SECURITY_CSP_EXTRA="img-src https://cdn.example.com"`. If you render your own inline script, use `useCspNonce(event)`.
- **CSRF:** cookie-authenticated `POST`/`PUT`/`PATCH`/`DELETE` requests to `/api/**` are rejected with **403** when `Sec-Fetch-Site` or `Origin` says they are cross-site. Same-origin requests, `NUXT_BETTER_AUTH_URL` and `NUXT_KNIT_SECURITY_TRUSTED_ORIGINS` pass. `/api/auth/**` keeps BetterAuth's own origin check. Requests without cookies (API clients, curl) aren't affected. Exempt webhooks with `NUXT_KNIT_SECURITY_CSRF_EXEMPT=/api/webhooks/`.

`pnpm manage check --deploy` runs Django-style deployment checks: secret strength, an HTTPS `NUXT_BETTER_AUTH_URL`, CSP and CSRF enabled, HSTS, the setup wizard not `always`, the auto-migrate mode, a real mail backend, the tasks backend and the storage settings.

## Tasks

Background tasks follow the Django 6.0 Tasks framework. Define them in any layer's `server/tasks/*.ts`. The server, `manage worker` and `manage runtask` all discover them.

```ts
// layers/blog/server/tasks/blog.ts
import { eq } from 'drizzle-orm'
import { defineTask } from '@framework/core/tasks'
import { post } from '../database/schema'

export const wordCount = defineTask({
  name: 'blog.word-count',
  async run(payload: { postId: number }, ctx) {
    const [row] = await ctx.db.select().from(post).where(eq(post.id, payload.postId))
    return { words: row?.body.split(/\s+/).length ?? 0 }   // JSON-serialisable
  },
})

export const nightly = defineTask({
  name: 'blog.nightly',
  schedule: '0 3 * * *',          // cron; enqueued by the worker or by Nitro's scheduler
  async run(_payload, ctx) { ctx.log('cleaning up') },
})
```

```ts
// any server route (auto-imported)
const task = await enqueue('blog.word-count', { postId: 1 })            // or enqueue(wordCount, …)
await enqueue('blog.word-count', { postId: 1 }, { runAt: new Date(Date.now() + 60_000) })
await getTaskResult(task.id!)                                            // database backend
```

Task files run inside Nitro and inside the CLI. Use `ctx.db`, which is typed with the merged schema, and explicit imports. Nitro auto-imports aren't available in them. `ctx` also has `enqueue`, `log`, `attempt` and `id`.

| Backend (`NUXT_KNIT_TASKS_BACKEND`) | Behaviour |
| --- | --- |
| `immediate` (default) | `enqueue()` runs the task in-process, once, and returns its result. A future `runAt` uses an in-memory timer. |
| `database` | `enqueue()` inserts a row in `knit_task` (status, attempts, result, error, runAt). Failures retry with exponential backoff (`maxAttempts`, `retryDelay`). |

With the database backend, the running server processes the queue itself (`NUXT_KNIT_TASKS_SERVER_WORKER=always`), because PGlite is single-process. When the server is stopped, run `pnpm manage worker [--concurrency 2] [--burst] [--no-schedule]`. Ctrl+C stops it gracefully: running tasks finish first. Scheduled tasks are enqueued by Nitro's `scheduledTasks` while the server runs, and by the worker otherwise. `pnpm manage runtask <name> --payload '{"postId":1}'` runs a task right away. Add `--enqueue` to queue it instead, or omit the name to list all tasks.

## Cache

```ts
const stats = await cached('blog:stats', () => computeStats(), { ttl: 60 })   // seconds
const cache = useCache()      // get, set(key, value, { ttl }), has, delete, clear, getOrSet
```

The cache lives in Nitro's `useStorage('cache')`, so Nitro's `defineCachedEventHandler` uses the same backend. `NUXT_KNIT_CACHE_DRIVER` can be `memory` (the default), `fs` (`.data/cache`) or `redis` (`NUXT_KNIT_CACHE_URL`). When several callers miss the same key at once, they share a single computation. `pnpm manage clearcache` empties the fs or redis cache.

## Messages (flash)

```ts
// server
flash(event, { type: 'success', title: 'Post published', description: post.title })
```

The message is stored in a cookie and appears as a Nuxt UI toast on the next page load or client navigation. The cookie is then cleared. After a `$fetch` you can show the message immediately with `useFlash().check()`. `useFlash().show({ type, title })` shows a toast without a server round trip. The types are `success`, `info`, `warning` and `error`.

## File storage

```ts
// schema: a FileField (the admin shows an upload widget for it automatically)
import { fileColumn } from '@framework/core/fields'
export const doc = pgTable('docs_doc', { id: serial('id').primaryKey(), attachment: fileColumn('attachment') })
// stores { key, name, size, type } as jsonb
```

```vue
<KnitFileInput v-model="form.attachment" accept="image/*,application/pdf" />
```

- `POST /api/_framework/files` takes multipart field `file` and requires a signed-in user. It checks the size (`NUXT_KNIT_STORAGE_MAX_SIZE`, 10 MiB by default) and the MIME type (`NUXT_KNIT_STORAGE_ALLOWED_TYPES`), and returns `{ files: StoredFile[] }`.
- `GET /api/_framework/files/<key>` serves the file with its stored content type, `nosniff`, a sandboxing CSP, and `attachment` disposition for types that aren't safe to show inline. Like Django's `MEDIA_URL`, it's public. Keys are UUID paths.
- Storage uses the local filesystem at `apps/web/.data/uploads` by default. Set `NUXT_KNIT_STORAGE_DRIVER=s3` with `NUXT_KNIT_STORAGE_S3_*` for any S3-compatible bucket (AWS, R2, MinIO). On the server, call `useFileStorage()` together with `saveFile` / `readFile` / `deleteFile` from `@framework/core/storage`. `fileUrl(file)` comes from `#framework/files-types`.

## Sitemaps & feeds

```ts
// layers/blog/server/sitemaps/blog.ts → merged into /sitemap.xml
export default defineSitemap(async () => [
  { loc: '/blog', changefreq: 'daily' },
  ...(await useDB().query.post.findMany()).map(p => ({ loc: `/blog/${p.slug}`, lastmod: p.updatedAt })),
])
```

```ts
// layers/blog/server/routes/blog/feed.xml.ts (RSS 2.0); atom.xml.ts serves Atom
export default defineFeed({
  title: 'Blog', link: '/blog',
  items: async () => posts.map(p => ({ title: p.title, link: `/blog/${p.slug}`, date: p.publishedAt })),
})
```

Relative URLs resolve against `NUXT_KNIT_SITE_URL`, then `NUXT_BETTER_AUTH_URL`, then the request (`getSiteUrl(event)`).

## Humanize

`shared/utils/humanize.ts` is auto-imported in components and on the server. It matches `django.contrib.humanize`:

| Function | Example |
| --- | --- |
| `naturaltime(date)` | "5 minutes ago", "1 day, 2 hours ago", "3 minutes from now" |
| `naturalday(date)` | "today", "yesterday", "tomorrow", "Nov 30, 2026" |
| `intcomma(1234567)` | "1,234,567" |
| `intword(1200000000)` | "1.2 billion" |
| `filesizeformat(4300000)` | "4.1 MB" |
| `` `vote${pluralize(n)}` `` / `pluralize(n, 'y,ies')` | "votes" / "ies" |
| `truncatewords(text, 3)` | "Knit is a …" |
| `ordinal(22)` | "22nd" |

## `manage` CLI

| Command | Description |
| --- | --- |
| `pnpm manage startapp <name> [--no-install]` | Scaffold a new layer and add it to `extends` |
| `pnpm manage makemigrations [--name <n>] [--empty]` | Compare all layer schemas with existing migrations and write new SQL (drizzle-kit generate) |
| `pnpm manage migrate` | Apply pending migrations (drizzle-kit migrate) |
| `pnpm manage showmigrations` | List migrations: `[X]` applied, `[ ]` pending |
| `pnpm manage createsuperuser [--email] [--name] [--noinput]` | Create an admin user. With `--noinput`, the password comes from `FRAMEWORK_SUPERUSER_PASSWORD` |
| `pnpm manage changepassword <email> [--noinput]` | Set a user's password and sign them out everywhere. With `--noinput`, the password comes from `FRAMEWORK_NEW_PASSWORD` |
| `pnpm manage sendtestemail <to>[,<to>…] [--mailer]` | Send a test email through the configured mailer |
| `pnpm manage shell` | A REPL with `db`, every table and the Drizzle operators preloaded. Top-level `await` works |
| `pnpm manage test [--unit\|--e2e\|--watch] [vitest args]` (or `pnpm test`) | Run the test suite with Vitest |
| `pnpm manage sqlmigrate <name>` | Print a migration's SQL (`0000_initial` or just `0000`) |
| `pnpm manage shell` | A REPL with `db`, every table, the Drizzle operators and `useModel` / `signals` / `ValidationError` preloaded. Top-level `await` works |
| `pnpm manage dbshell [-c <sql>]` | SQL shell for the project database (PGlite or Postgres): `\dt`, `\d <table>`, `\q` |
| `pnpm manage dumpdata [table…] [-o file] [--indent n]` | Dump rows as a Django-style fixture `[{ model, pk, fields }]`. Select by layer (`example-blog`), SQL name (`blog_post`) or export name (`post`); default: everything |
| `pnpm manage loaddata <file…>` | Load fixtures: upsert by primary key, tables in foreign-key order, one transaction, sequences reset. Signals and validation are skipped (like Django's raw save) |
| `pnpm manage flush [--noinput]` | Delete all rows from every table (`TRUNCATE … RESTART IDENTITY CASCADE`). Keeps the schema and migration history |
| `pnpm manage seed [layer…]` | Run each layer's `server/database/seed.ts`, in layer order |
| `pnpm manage inspectdb <layer> [--out dir]` | Introspect the database into Drizzle code (drizzle-kit pull), written to `<layer>/.inspectdb/` for you to review and move into `schema.ts` |
| `pnpm manage <custom>` | Commands from every layer's `commands/*.ts` (see below). They show up in `pnpm manage --help` |
| `pnpm manage check` (or `pnpm check`) | Health check: Node version, layers, admin files, `app.vue`, secret, pending migrations, admin user |
| `pnpm manage check --deploy` | Adds production checks: secret, HTTPS URL, CSP/CSRF/HSTS, setup wizard, auto-migrate, mail, tasks, storage |
| `pnpm manage worker [--concurrency n] [--burst] [--no-schedule]` | Process the database task queue and run scheduled tasks |
| `pnpm manage runtask [name] [--payload json] [--enqueue]` | Run a task now (or queue it). Without a name, it lists the tasks |
| `pnpm manage clearcache` | Empty the fs or redis cache |

Errors print as one readable line. Set `DEBUG=1` to see the stack trace. The CLI loads `apps/web/.env` just like `pnpm dev` does.

```text
$ pnpm manage shell
knit> await db.query.post.findMany({ with: { category: true }, limit: 3 })
knit> await db.select().from(user).where(eq(user.role, 'admin'))
```

When piping output (e.g. `dumpdata`), use `pnpm -s manage …` or `--output`, so pnpm's own banner stays out of the file.

### Seeds

A layer can ship demo or reference data in `server/database/seed.ts`. Make it idempotent:

```ts
import { defineSeed } from '@framework/core/commands'
import { useModel } from '@framework/core/models'
import { category } from './schema'

export default defineSeed(async ({ db, project, layer }) => {
  const categories = useModel(category, { db })
  if (!(await categories.exists({ slug: 'news' }))) await categories.create({ name: 'News', slug: 'news' })
})
```

### Custom management commands

Every `<layer>/commands/<name>.ts` becomes `pnpm manage <name>` (Django: `management/commands`). `startapp`
scaffolds one, and `layers/example-blog/commands/publishpost.ts` is a working example.

```ts
// layers/shop/commands/restock.ts → pnpm manage restock mug
import { defineManageCommand } from '@framework/core/commands'
import { useModel } from '@framework/core/models'
import { product } from '../server/database/schema'

export default defineManageCommand({
  meta: { description: 'Put a product back in stock' },
  args: {                                         // citty argument definitions
    slug: { type: 'positional', required: true },
  },
  async run({ args, db, schema, project }) {      // the database is opened and closed for you
    const products = useModel(product, { db })
    const item = await products.get({ slug: args.slug })
    await products.update(item.id, { inStock: true })
  },
})
```

The command name is the file name. Built-in names can't be overridden. When two layers define the same name, the first
layer in INSTALLED_APPS order (core, feature layers, the app) wins. Files starting with `_` are ignored.

Migrations for the whole project live in one folder, `apps/web/server/database/migrations`, because tables in one layer reference tables in another. Commit them.

## Testing

`pnpm test` runs everything; `pnpm manage test --unit` skips the e2e build. Filter like Vitest: `pnpm manage test blog -t "published"`.

| Django | Knit (`@framework/core/testing`) |
| --- | --- |
| `TestCase` test database | `createTestDatabase({ schema })`: a fresh in-memory PGlite with your migrations applied. `reset()` truncates; `close()` disposes |
| model_bakery / factory_boy | `defineFactory(table, n => defaults)` → `build()`, `create(db)`, `createMany(db, n)`, all typed against the table |
| `django.test.Client` + `force_login` | `createTestClient(baseURL)` → `get/post/patch/delete` with a cookie jar, plus `signIn(email, password)` |
| `LiveServerTestCase` | `@nuxt/test-utils/e2e` `setup({ rootDir })` builds and boots the real app |

Put app tests in `layers/<app>/test/*.test.ts`. They are picked up automatically (see [`layers/example-blog/test/blog.test.ts`](layers/example-blog/test/blog.test.ts)):

```ts
import * as coreSchema from '@framework/core/schema'
import { createTestDatabase, defineFactory, type TestDatabase } from '@framework/core/testing'
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest'
import * as blogSchema from '../server/database/schema'

const schema = { ...coreSchema, ...blogSchema }
const posts = defineFactory(blogSchema.post, n => ({ title: `Post ${n}`, slug: `post-${n}` }))

let t: TestDatabase<typeof schema>
beforeAll(async () => { t = await createTestDatabase({ schema }) })
beforeEach(() => t.reset())
afterAll(() => t.close())

it('creates posts', async () => {
  await posts.createMany(t.db, 3, { published: true })
  expect(await t.db.$count(blogSchema.post)).toBe(3)
})
```

For end-to-end tests over HTTP, set `NUXT_FRAMEWORK_DATA_DIR=memory://`, `NUXT_FRAMEWORK_AUTO_MIGRATE=always` and `NUXT_FRAMEWORK_ALLOW_SETUP=always` before `setup()`. [`packages/core/test/e2e/admin.test.ts`](packages/core/test/e2e/admin.test.ts) shows this. CI (`.github/workflows/ci.yml`) runs typecheck, `check`, the tests and a production build on every push and PR.

## Configuration

| Env var | Default | Description |
| --- | --- | --- |
| `NUXT_BETTER_AUTH_SECRET` | insecure dev secret | **Required in production.** At least 32 random characters. |
| `NUXT_BETTER_AUTH_URL` | from the request | Public base URL, e.g. `https://example.com` |
| `DATABASE_URL` | — | `postgres://user:pass@host:5432/db` switches from PGlite to a Postgres server (node-postgres), for the app and `manage` |
| `NUXT_FRAMEWORK_DATA_DIR` | `apps/web/.data/pglite` | PGlite data directory (relative paths resolve from the app) |
| `NUXT_FRAMEWORK_AUTO_MIGRATE` | `dev` | Apply pending migrations at startup: `dev` · `always` · `never` |
| `NUXT_FRAMEWORK_ALLOW_SETUP` | `dev` | First-admin wizard at `/admin/setup`: `dev` · `always` · `never` |
| `NUXT_BETTER_AUTH_APP_NAME` | `Knit` | Site name in auth emails |
| `NUXT_BETTER_AUTH_REQUIRE_EMAIL_VERIFICATION` | `false` | Block sign-in until the email is verified |
| `NUXT_BETTER_AUTH_RATE_LIMIT` | `true` | BetterAuth rate limiting (keyed on the client IP) |
| `NUXT_BETTER_AUTH_TRUST_PROXY` | `false` | Take the client IP from `X-Forwarded-For`; enable only behind a reverse proxy |
| `NUXT_MAIL_MAILER` | `console` (or `smtp` if a URL is set) | `console` · `smtp` · `memory` |
| `NUXT_MAIL_URL` | — | SMTP connection URL |
| `NUXT_MAIL_FROM` | `Knit <webmaster@localhost>` | Default sender |
| `FRAMEWORK_SUPERUSER_PASSWORD` | — | Password for `createsuperuser --noinput` |
| `FRAMEWORK_NEW_PASSWORD` | — | New password for `changepassword --noinput` |

Platform services are configured with `NUXT_KNIT_*` variables: `NUXT_KNIT_SECURITY_*`, `NUXT_KNIT_TASKS_*`, `NUXT_KNIT_CACHE_*`, `NUXT_KNIT_STORAGE_*` and `NUXT_KNIT_SITE_URL`. Each maps to `runtimeConfig.knit.*` in `packages/core/nuxt.config.ts`.

Every variable is optional in development. `apps/web/.env.example` documents them all: `cp apps/web/.env.example apps/web/.env`.

### Databases

PGlite (embedded Postgres, one process at a time) is the default and needs no setup. For production, or to run
several processes at once, point Knit at a Postgres server:

```bash
DATABASE_URL=postgres://knit:secret@localhost:5432/knit pnpm manage migrate
DATABASE_URL=postgres://knit:secret@localhost:5432/knit pnpm dev
```

The same migrations, model service and commands work on both. The lock file applies only to PGlite. The URL is read at
runtime (put it in `apps/web/.env` or the server's environment). The generated drizzle-kit config also reads it from the
environment, so the password is never written to disk.

The project app is configured in the root `package.json`:

```json
"framework": { "app": "apps/web", "layersDir": "layers", "migrationsDir": "server/database/migrations" }
```

## How it works

1. **Schema discovery.** A Nuxt module in `@framework/core` scans every layer for `server/database/schema.ts` and generates `.nuxt/framework/schema.ts`, which merges them. It is importable as `#framework/schema`. Global types (`Framework.Schema`, `Framework.Database`) make `useDB()` fully typed.
2. **Admin discovery.** The same module finds every layer's `admin.ts` and imports them when the server starts (like Django's `admin.autodiscover()`).
3. **The model layer** (`@framework/core/models`) keeps model meta and signal receivers in one registry, shared by Nitro and the CLI. Metas registered in a layer's `schema.ts` are therefore active wherever that schema is loaded.
4. **The CLI** loads your app's `nuxt.config` with Nuxt's own loader. It therefore sees exactly the layers the app sees, passes their schemas to drizzle-kit, and finds each layer's `commands/` and `seed.ts`.

## Working with AI agents

- **`AGENTS.md`** gives coding agents the architecture, conventions, commands and gotchas. `CLAUDE.md` points to it.
- **MCP servers** are configured in `.mcp.json` (Claude Code), `.cursor/mcp.json` and `.vscode/mcp.json`:
  - `nuxt`: https://nuxt.com/mcp
  - `nuxt-ui`: https://ui.nuxt.com/mcp
  - `better-auth`: https://mcp.better-auth.com/mcp

## Troubleshooting

Start with `pnpm check`. It catches most of the problems below.

| Symptom | Fix |
| --- | --- |
| `… is in use by process N` | Stop `pnpm dev` (or the other `manage` command), then retry |
| `relation "…" does not exist` | `pnpm manage makemigrations`, then restart `pnpm dev` (or run `pnpm manage migrate`) |
| `Failed to load tsconfig '…/.nuxt/tsconfig.app.json'` | A layer hasn't generated its types yet. Run `pnpm install` (every layer runs `nuxt prepare` on install) |
| `/admin` keeps sending you to setup | No user has the `admin` role yet. Finish the wizard or run `pnpm manage createsuperuser` |
| Admin shows "No models registered" | Check that the layer is in `extends` and has a root-level `admin.ts`, then restart `pnpm dev` |
| Admin layout doesn't render | `app/app.vue` must wrap `<NuxtPage />` in `<NuxtLayout>` inside `<UApp>` |
| Types for a new layer don't resolve | The layer needs `drizzle-orm` in its `package.json` (`startapp` adds it). Run `pnpm install` |

## Scripts

```bash
pnpm dev          # dev server for apps/web (applies migrations, prints the admin URL)
pnpm build        # production build
pnpm typecheck    # typecheck every package (and the tests)
pnpm test         # unit + e2e tests
pnpm check        # project health check
pnpm manage …     # management commands
```

## Deploying

1. Set `NUXT_BETTER_AUTH_SECRET` (e.g. `openssl rand -base64 32`) and `NUXT_BETTER_AUTH_URL` (email links use it). Set `NUXT_MAIL_URL` so verification and reset emails are actually sent.
2. Run `pnpm build`, then run `node apps/web/.output/server/index.mjs`. Production doesn't auto-migrate unless `NUXT_FRAMEWORK_AUTO_MIGRATE=always`.
3. Create the first admin with `pnpm manage createsuperuser --noinput --email you@example.com` (password from `FRAMEWORK_SUPERUSER_PASSWORD`).
4. Run `pnpm manage check --deploy` with the production environment and fix every error it reports.

## Stack

Nuxt 4 · Nitro · Vue 3 · Nuxt UI 4 · Tailwind CSS 4 · Drizzle ORM · drizzle-zod · Zod 4 · BetterAuth · PGlite · node-postgres · citty · @clack/prompts · TypeScript 6 (vue-tsc doesn't support TypeScript 7 yet)
Nuxt 4 · Nitro · Vue 3 · Nuxt UI 4 · Tailwind CSS 4 · Drizzle ORM · drizzle-zod · Zod 4 · BetterAuth · PGlite · nodemailer · citty · @clack/prompts · TypeScript 6 (vue-tsc doesn't support TypeScript 7 yet)
