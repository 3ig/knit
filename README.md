<p align="center">
  <img src="docs/assets/logo.svg" width="72" height="72" alt="Knit">
</p>

<h1 align="center">Knit</h1>

<p align="center">
  <strong>The batteries-included full-stack framework for TypeScript.</strong><br>
  Models, an admin, auth and permissions, REST APIs, background tasks and realtime, in one typed project. Built on Nuxt, for people and coding agents.
</p>

<p align="center">
  <a href="https://github.com/3ig/knit/actions/workflows/ci.yml"><img src="https://github.com/3ig/knit/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-c74b29" alt="MIT license"></a>
  <img src="https://img.shields.io/badge/node-%E2%89%A522-c74b29" alt="Node 22+">
  <img src="https://img.shields.io/badge/TypeScript-strict-c74b29" alt="Strict TypeScript">
  <a href="https://3ig.github.io/knit/"><img src="https://img.shields.io/badge/docs-3ig.github.io%2Fknit-c74b29" alt="Docs"></a>
</p>

<p align="center">
  <a href="https://3ig.github.io/knit/">Website</a> ·
  <a href="docs/getting-started.md">Getting started</a> ·
  <a href="docs/README.md">Documentation</a> ·
  <a href="CHANGELOG.md">Changelog</a>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/dashboard-dark.png">
  <img src="docs/screenshots/dashboard-light.png" alt="The Knit admin dashboard">
</picture>

```bash
pnpm create knit my-app      # asks whether to include the example apps
cd my-app
pnpm dev                     # → open http://localhost:3000/admin
```

That's all. `create-knit` installs the dependencies and writes the initial migration; Knit itself comes from npm (`@knit-framework/core`, `@knit-framework/cli`), so upgrading is `pnpm up "@knit-framework/*"` (see [Upgrading](docs/upgrading.md)). On first run, Knit creates the database and applies migrations, and `/admin` asks you to create the first admin account. No Docker, no database server, no `.env` file: Knit ships with **PGlite**, which is real Postgres compiled to WASM and stored in `apps/web/.data/pglite`. Switch to a Postgres server with `DATABASE_URL` when you need one. All settings are optional and documented in [`apps/web/.env.example`](apps/web/.env.example); copy it to `apps/web/.env` to change them.

Want to work on Knit itself? Clone this repository: `pnpm install && pnpm dev` runs the framework with the example apps (see [CONTRIBUTING.md](CONTRIBUTING.md)).

## Why Knit

Most TypeScript projects start by choosing and wiring a dozen libraries. Knit ships them already working together, and you describe your app in a few small files:

```ts
// layers/shop/server/database/schema.ts: a model
export const product = pgTable('shop_product', {
  id: serial('id').primaryKey(),
  name: varchar('name', { length: 200 }).notNull(),
  price: numeric('price', { precision: 10, scale: 2 }).notNull(),
})

// layers/shop/admin.ts: an admin screen with search, filters, forms and history
registerAdminModel(product, { listDisplay: ['name', 'price'], searchFields: ['name'] })

// layers/shop/server/resources/products.ts: a REST API with permissions and OpenAPI
export default defineResource(product, {
  permissions: { list: 'public', create: 'shop.add_product' },
})
```

`pnpm manage makemigrations && pnpm manage migrate`, and the table, the admin and the API exist, typed end to end.

What you get:
- **One typed database for the whole project.** Every app's tables merge into a single `useDB()`, so relational queries across apps are fully typed.
- **A real admin.** Generated from your tables: list views with search, filters and date drill-down; forms with fieldsets, inlines, many-to-many and file uploads; bulk actions; CSV export; change history. Light and dark mode, a ⌘K command palette, and English, German and Spanish out of the box.
- **Public APIs and forms.** `defineResource()` turns a table into a permissioned REST API with row-level scoping and an OpenAPI document; `<KnitModelForm>` renders a validated form for it.
- **Auth that's already wired.** Email/password, verification, password reset, rate limiting, impersonation, plus groups and per-model permissions. Staff see only what their groups allow.
- **Realtime.** Channels over Server-Sent Events or WebSockets with the same permission rules as the API, `broadcastModel()` to push model changes after commit, and a Postgres LISTEN/NOTIFY backend for several instances. The example blog's comments update live.
- **The rest of the batteries.** Background tasks with a worker and cron, cache, flash messages, file storage (disk or S3), sitemaps and feeds, security headers with CSRF protection and CSP, and [LogLayer](https://loglayer.dev) logging: pretty in dev, JSON in production, secrets redacted.
- **Tested and typed.** Strict TypeScript everywhere, a test framework with factories and an HTTP client, and CI out of the box.
- **Built for agents.** The project describes itself: a `knit` MCP server and `pnpm manage describe --json` list every model, relation, resource, route and task. Agents also get a short `AGENTS.md`, skills, `llms.txt`, and MCP servers for Nuxt, Nuxt UI and BetterAuth, configured for Claude Code, Cursor and VS Code.

## Apps are Nuxt layers

A Knit project is made of **apps**: self-contained folders, each with its own models, admin, API, pages, commands and tests. An app is a [Nuxt layer](https://nuxt.com/docs/getting-started/layers), and your project installs it by listing it in `extends`:

```text
apps/web/nuxt.config.ts        extends: ['@knit-framework/core', '../../layers/blog', '../../layers/shop']
                                         └─────────┬──────────┘   └───────┬────────┘   └───────┬────────┘
                                          auth, admin, tasks…          your app             your app
```

Nuxt already merges every layer's **pages, components, composables, API routes, server middleware, plugins, translations and config**. Knit's kernel adds conventions on top: it scans each app for the files below and wires them up, so dropping a file into an app is all it takes.

| Put this in an app | Knit turns it into |
| --- | --- |
| `server/database/schema.ts` | Tables merged into one typed `useDB()`, migrations, `useModel` |
| `admin.ts` | Admin screens, discovered at startup |
| `server/resources/*.ts` | Public REST APIs + OpenAPI |
| `server/tasks/*.ts` | Background and cron jobs |
| `server/channels/*.ts` | Realtime channels over SSE / WebSockets |
| `commands/*.ts` | `pnpm manage <name>` |
| `server/database/seed.ts` | `pnpm manage seed` |
| `app/pages/**`, `app/components/**` | Routes and components (plain Nuxt) |
| `i18n/locales/*.json` | Translations, including model names |
| `test/*.test.ts` | Picked up by `pnpm test` |
| `knit: { spa: true }` in `nuxt.config.ts` | The app's pages render client-side |

What that buys you:

- **One project, many apps, one type system.** Each app's tables merge into a single schema, so a query in one app joins another app's tables with full types (`useDB().query.post.findMany({ with: { author: true } })` spans `blog` and core's `auth`).
- **Override anything.** Your project (`apps/web`) always wins: define a page, component or translation with the same name and it replaces the one from an app or from core. Between layers, the one listed earlier in `extends` wins (list an app before `@knit-framework/core` to replace a core component); for translations, every app beats core.
- **Apps are packages.** A layer is a folder with a `package.json`, so a "reusable app" is just a package. Share it across projects or publish it to npm, and install it with one line in `extends`.
- **Knit itself is an app.** `@knit-framework/core` is itself a layer, which is why the admin, auth and accounts pages work exactly like your own code, and can be overridden the same way.
- **New apps in one command.** `pnpm manage startapp shop` creates `layers/shop/` with a model, its admin screen, a REST API, a page, a seed, a command and a test, and adds it to `extends`. `pnpm manage generate` adds single files later.

[How Knit works](docs/architecture.md) shows what happens at build time, and [`layers/example-blog`](layers/example-blog) is a complete app to copy from.

## A tour

| | |
| :---: | :---: |
| <img src="docs/screenshots/posts-list-light.png" alt="List view with filters and date drill-down"><br>**List views:** search, filters, date drill-down, bulk actions, export | <img src="docs/screenshots/post-form-dark.png" alt="Change form"><br>**Forms:** fieldsets, help text, file uploads, history, ⌘S |
| <img src="docs/screenshots/command-palette-dark.png" alt="Command palette"><br>**⌘K palette:** jump to any model or action | <img src="docs/screenshots/permissions-dark.png" alt="Group permissions"><br>**Groups & permissions:** staff see what their groups allow |
| <img src="docs/screenshots/german-light.png" alt="Admin in German"><br>**i18n:** English, German and Spanish out of the box | <img src="docs/screenshots/blog-post-light.png" alt="Blog post with comments"><br>**Your site:** public resources and forms, moderated comments |
| <img src="docs/screenshots/setup.png" alt="First-run setup wizard"><br>**First run:** create, dev, create your admin | <img src="docs/screenshots/posts-list-dark.png" alt="List view in dark mode"><br>**Light and dark**, in Knit's own terracotta |

## Documentation

| | |
| --- | --- |
| **Start** | [Getting started](docs/getting-started.md) · [Development environment](docs/development.md) · [How Knit works](docs/architecture.md) |
| **Build** | [Models & data](docs/models.md) · [Admin](docs/admin.md) · [Resources & forms](docs/resources.md) · [Auth & permissions](docs/auth.md) · [Email](docs/email.md) · [Files](docs/files.md) |
| **Batteries** | [Internationalization](docs/i18n.md) · [Background tasks](docs/tasks.md) · [Realtime](docs/realtime.md) · [Cache, messages & humanize](docs/utilities.md) · [Sitemaps & feeds](docs/sitemaps-and-feeds.md) · [Security](docs/security.md) |
| **Operate** | [Rendering modes](docs/rendering.md) · [Logging](docs/logging.md) · [Testing](docs/testing.md) · [`manage` CLI](docs/cli.md) · [Configuration](docs/configuration.md) · [Deployment](docs/deployment/index.md) · [Upgrading](docs/upgrading.md) · [Troubleshooting](docs/troubleshooting.md) |
| **Agents** | [Working with AI agents](docs/ai-agents.md) · [AGENTS.md](AGENTS.md) |
| **Coming from** | [Django](docs/coming-from-django.md) |

## Everyday commands

```bash
pnpm dev                                   # dev server (applies migrations, prints the admin URL)
pnpm manage startapp shop                  # new app: model, admin, API, page, seed, test
pnpm manage generate task shop cleanup     # one more file: resource | task | channel | command | test | page
pnpm manage makemigrations --name add_x    # after changing a schema
pnpm manage migrate                        # apply it (works while pnpm dev runs)
pnpm manage describe                       # everything the project contains (--json for tools)
pnpm manage shell                          # REPL with db, every table and useModel
pnpm test                                  # unit + e2e tests
pnpm check                                 # project health check (add --deploy for production)
pnpm services                              # Postgres + Mailpit in Docker (see docs/development.md)
```

## Requirements

Node.js 22+ and pnpm 10+ (developed on Node 26 and pnpm 12).

## Contributing

Issues and pull requests are welcome; see [CONTRIBUTING.md](CONTRIBUTING.md). Report security issues privately as described in [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)

## Stack

Nuxt 4 · Nitro · Vue 3 · Nuxt UI 4 · Tailwind CSS 4 · Drizzle ORM · drizzle-zod · Zod 4 · BetterAuth · PGlite · node-postgres · nodemailer · unstorage · LogLayer · citty · Vitest · TypeScript 6 (vue-tsc doesn't support TypeScript 7 yet)
