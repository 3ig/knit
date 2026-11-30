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
| `models.py` | `server/database/schema.ts`, plain Drizzle tables |
| `INSTALLED_APPS` | `extends: [...]` in `apps/web/nuxt.config.ts` |
| `makemigrations` / `migrate` | `pnpm manage makemigrations` / `pnpm manage migrate` |
| `admin.py` + `admin.site.register` | `admin.ts` + `registerAdminModel(table, { ... })` |
| `createsuperuser` | `pnpm manage createsuperuser` |
| `request.user`, `@staff_member_required` | `requireAuth(event)`, `requireAdmin(event)` |

What you get:
- **One typed database for the whole project.** Every layer's schema is merged into a single `useDB()`, so relational queries across apps are fully typed.
- **A real admin.** It reads your Drizzle tables and builds list views, forms, validation (drizzle-zod), foreign-key pickers and REST endpoints from them. Only users with the `admin` role can reach it.
- **Auth that's already wired.** BetterAuth with email/password, sessions and the admin plugin (roles, bans, impersonation).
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

Every registered model gets these endpoints, all requiring the `admin` role:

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

## Auth

BetterAuth is mounted at `/api/auth/*` with email/password sign-in and the `admin()` plugin.

**Server** (auto-imported in any layer's `server/`):

```ts
export default defineEventHandler(async (event) => {
  const session = await requireAuth(event)      // 401 if signed out, 403 if banned
  // await requireAdmin(event)                  // 403 unless role includes "admin"
  // await getAuthSession(event)                // session or null, cached per request
  // useServerAuth().api.listUsers({ ... })     // full BetterAuth server API
  return { hello: session.user.name }
})
```

**Client** (auto-imported composable):

```vue
<script setup lang="ts">
const { user, loggedIn, isAdmin, signIn, signUp, signOut, fetchSession, client } = useAuth()
await fetchSession()
</script>
```

`client` is the full BetterAuth Vue client, including `client.admin.*`.

## `manage` CLI

| Command | Description |
| --- | --- |
| `pnpm manage startapp <name> [--no-install]` | Scaffold a new layer and add it to `extends` |
| `pnpm manage makemigrations [--name <n>] [--empty]` | Compare all layer schemas with existing migrations and write new SQL (drizzle-kit generate) |
| `pnpm manage migrate` | Apply pending migrations (drizzle-kit migrate) |
| `pnpm manage showmigrations` | List migrations: `[X]` applied, `[ ]` pending |
| `pnpm manage createsuperuser [--email] [--name] [--noinput]` | Create an admin user. With `--noinput`, the password comes from `FRAMEWORK_SUPERUSER_PASSWORD` |
| `pnpm manage shell` | A REPL with `db`, every table and the Drizzle operators preloaded. Top-level `await` works |
| `pnpm manage check` (or `pnpm check`) | Health check: Node version, layers, admin files, `app.vue`, secret, pending migrations, admin user |

Errors print as one readable line. Set `DEBUG=1` to see the stack trace. The CLI loads `apps/web/.env` just like `pnpm dev` does.

```text
$ pnpm manage shell
knit> await db.query.post.findMany({ with: { category: true }, limit: 3 })
knit> await db.select().from(user).where(eq(user.role, 'admin'))
```

Migrations for the whole project live in one folder, `apps/web/server/database/migrations`, because tables in one layer reference tables in another. Commit them.

## Configuration

| Env var | Default | Description |
| --- | --- | --- |
| `NUXT_BETTER_AUTH_SECRET` | insecure dev secret | **Required in production.** At least 32 random characters. |
| `NUXT_BETTER_AUTH_URL` | from the request | Public base URL, e.g. `https://example.com` |
| `NUXT_FRAMEWORK_DATA_DIR` | `apps/web/.data/pglite` | PGlite data directory (relative paths resolve from the app) |
| `NUXT_FRAMEWORK_AUTO_MIGRATE` | `dev` | Apply pending migrations at startup: `dev` · `always` · `never` |
| `NUXT_FRAMEWORK_ALLOW_SETUP` | `dev` | First-admin wizard at `/admin/setup`: `dev` · `always` · `never` |
| `FRAMEWORK_SUPERUSER_PASSWORD` | — | Password for `createsuperuser --noinput` |

Every variable is optional in development. `apps/web/.env.example` documents them all: `cp apps/web/.env.example apps/web/.env`.

The project app is configured in the root `package.json`:

```json
"framework": { "app": "apps/web", "layersDir": "layers", "migrationsDir": "server/database/migrations" }
```

## How it works

1. **Schema discovery.** A Nuxt module in `@framework/core` scans every layer for `server/database/schema.ts` and generates `.nuxt/framework/schema.ts`, which merges them. It is importable as `#framework/schema`. Global types (`Framework.Schema`, `Framework.Database`) make `useDB()` fully typed.
2. **Admin discovery.** The same module finds every layer's `admin.ts` and imports them when the server starts (like Django's `admin.autodiscover()`).
3. **The CLI** loads your app's `nuxt.config` with Nuxt's own loader. It therefore sees exactly the layers the app sees, and passes their schemas to drizzle-kit.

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
pnpm typecheck    # typecheck every package
pnpm check        # project health check
pnpm manage …     # management commands
```

## Deploying

1. Set `NUXT_BETTER_AUTH_SECRET` (e.g. `openssl rand -base64 32`) and `NUXT_BETTER_AUTH_URL`.
2. Run `pnpm build`, then run `node apps/web/.output/server/index.mjs`. Production doesn't auto-migrate unless `NUXT_FRAMEWORK_AUTO_MIGRATE=always`.
3. Create the first admin with `pnpm manage createsuperuser --noinput --email you@example.com` (password from `FRAMEWORK_SUPERUSER_PASSWORD`).

## Stack

Nuxt 4 · Nitro · Vue 3 · Nuxt UI 4 · Tailwind CSS 4 · Drizzle ORM · drizzle-zod · Zod 4 · BetterAuth · PGlite · citty · @clack/prompts · TypeScript 6 (vue-tsc doesn't support TypeScript 7 yet)
