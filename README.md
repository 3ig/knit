<p align="center">
  <img src="docs/assets/logo.svg" width="72" height="72" alt="Knit">
</p>

<h1 align="center">Knit</h1>

<p align="center">
  <strong>The batteries-included, Django-inspired meta-framework for TypeScript.</strong><br>
  Apps, models, an auto-generated admin, auth with groups and permissions, background tasks and a <code>manage</code> CLI, built on Nuxt 4, Drizzle ORM, BetterAuth and Nuxt UI.
</p>

<p align="center">
  <a href="https://github.com/3ig/knit/actions/workflows/ci.yml"><img src="https://github.com/3ig/knit/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-c74b29" alt="MIT license"></a>
  <img src="https://img.shields.io/badge/node-%E2%89%A522-c74b29" alt="Node 22+">
  <img src="https://img.shields.io/badge/TypeScript-strict-c74b29" alt="Strict TypeScript">
  <a href="docs/README.md"><img src="https://img.shields.io/badge/docs-guides-c74b29" alt="Docs"></a>
</p>

<p align="center">
  <a href="docs/getting-started.md">Getting started</a> ·
  <a href="docs/django.md">Django → Knit</a> ·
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

If you know Django, you already know Knit:

| Django | Knit |
| --- | --- |
| `startapp blog` | `pnpm manage startapp blog` creates a Nuxt layer in `layers/blog` |
| `models.py` + `makemigrations` / `migrate` | Drizzle tables in `server/database/schema.ts` + the same commands |
| `Model.objects`, `clean()`, signals | `useModel(table)`, `defineModelMeta(…)`, `signals.preSave.connect(…)` |
| `admin.py` | `admin.ts` + `registerAdminModel(table, { listFilter, actions, inlines, … })` |
| `ModelForm`, DRF `ModelViewSet` | `<KnitModelForm>`, `defineResource(table, { permissions, scope })` + OpenAPI |
| `django.contrib.auth` | Users, staff, superusers, groups, permissions, `/accounts/*` pages |
| `gettext`, `LANGUAGES`, `LocaleMiddleware` | `t()`, per-layer `i18n/locales/*.json`, cookie/`Accept-Language` detection |
| Tasks, cache, messages, mail, sitemaps, feeds | `defineTask`, `cached`, `flash`, `sendMail`, `defineSitemap`, `defineFeed` |
| Django Channels | `defineChannel`, `publish`, `broadcastModel`, `useRealtime` (SSE or WebSocket) |
| `TestCase`, `manage.py test` | `createTestDatabase`, `defineFactory`, `createTestClient`, `pnpm test` |

The full mapping is in **[Django → Knit](docs/django.md)**.

What you get:
- **One typed database for the whole project.** Every app's tables merge into a single `useDB()`, so relational queries across apps are fully typed.
- **A real admin.** Generated from your tables: list views with search, filters and date drill-down; forms with fieldsets, inlines, many-to-many and file uploads; bulk actions; CSV export; change history. Light and dark mode, a ⌘K command palette, and English, German and Spanish out of the box.
- **Public APIs and forms.** `defineResource()` turns a table into a permissioned REST API with row-level scoping and an OpenAPI document; `<KnitModelForm>` renders a validated form for it.
- **Auth that's already wired.** Email/password, verification, password reset, rate limiting, impersonation, plus Django-style groups and per-model permissions. Staff see only what their groups allow.
- **Realtime.** Channels over Server-Sent Events or WebSockets with the same permission rules as the API, `broadcastModel()` to push model changes after commit, and a Postgres LISTEN/NOTIFY backend for several instances. The example blog's comments update live.
- **The rest of the batteries.** Background tasks with a worker and cron, cache, flash messages, file storage (disk or S3), sitemaps and feeds, security headers with CSRF protection and CSP, and [LogLayer](https://loglayer.dev) logging: pretty in dev, JSON in production, secrets redacted.
- **Tested and typed.** Strict TypeScript everywhere, a test framework with factories and an HTTP client, and CI out of the box.
- **Built for agents.** The project describes itself: a `knit` MCP server and `pnpm manage describe --json` list every model, relation, resource, route and task. Agents also get a short `AGENTS.md`, skills, `llms.txt`, and MCP servers for Nuxt, Nuxt UI and BetterAuth, configured for Claude Code, Cursor and VS Code.

## Apps are Nuxt layers

Django's best idea is the **app**: a self-contained folder with its models, admin, views, templates, management commands and tests, which you plug into a project by adding it to `INSTALLED_APPS`. Knit gets the same thing from [Nuxt layers](https://nuxt.com/docs/getting-started/layers), a Nuxt feature that lets one project *extend* other directories that each look like a small Nuxt app.

```text
apps/web/nuxt.config.ts        extends: ['@knit-framework/core', '../../layers/blog', '../../layers/shop']
                                         └──────┬───────┘   └──────┬──────────┘   └──────┬──────────┘
                                          django.contrib        your app             your app
```

Nuxt already merges every layer's **pages, components, composables, API routes, server middleware, plugins, translations and config**. Knit adds Django's conventions on top. Its kernel scans each layer for these files and wires them up, so dropping a file into an app is all it takes:

| Put this in a layer | Django equivalent | Knit turns it into |
| --- | --- | --- |
| `server/database/schema.ts` | `models.py` | Tables merged into one typed `useDB()`, migrations, `useModel` |
| `admin.ts` | `admin.py` | Admin screens, auto-discovered at startup |
| `server/resources/*.ts` | DRF viewsets | Public REST APIs + OpenAPI |
| `server/tasks/*.ts` | tasks | Background and cron jobs |
| `server/channels/*.ts` | Channels consumers | Realtime channels over SSE / WebSockets |
| `commands/*.ts` | `management/commands/` | `pnpm manage <name>` |
| `server/database/seed.ts` | fixtures / data migrations | `pnpm manage seed` |
| `app/pages/**`, `app/components/**` | `templates/`, views | Routes and components (plain Nuxt) |
| `i18n/locales/*.json` | `locale/` | Translations, including model names |
| `test/*.test.ts` | `tests.py` | Picked up by `pnpm test` |
| `knit: { spa: true }` in `nuxt.config.ts` | — | The app's pages render client-side |

What that buys you:

- **One project, many apps, one type system.** Each app's tables merge into a single schema, so a query in one app joins another app's tables with full types (`useDB().query.post.findMany({ with: { author: true } })` spans `blog` and core's `auth`).
- **Override like Django templates.** Your project (`apps/web`) always wins: define a page, component or translation with the same name and it replaces the one from an app or from core. Between layers, the one listed earlier in `extends` wins (list an app before `@knit-framework/core` to replace a core component); for translations, every app beats core.
- **Apps are packages.** A layer is a folder with a `package.json`, so a "reusable app" is just a package. Share it across projects or publish it to npm, and install it with one line in `extends`.
- **The framework is an app too.** `@knit-framework/core` is itself a layer, which is why the admin, auth and accounts pages work exactly like your own code, and can be overridden the same way.
- **New apps in one command.** `pnpm manage startapp shop` creates `layers/shop/` with a model, an admin registration and a command, and adds it to `extends` (your `INSTALLED_APPS`).

[How Knit works](docs/architecture.md) shows what happens at build time, and [`layers/example-blog`](layers/example-blog) is a complete app to copy from.

## A tour

| | |
| :---: | :---: |
| <img src="docs/screenshots/posts-list-light.png" alt="List view with filters and date drill-down"><br>**List views:** search, filters, date drill-down, bulk actions, export | <img src="docs/screenshots/post-form-dark.png" alt="Change form"><br>**Forms:** fieldsets, help text, file uploads, history, ⌘S |
| <img src="docs/screenshots/command-palette-dark.png" alt="Command palette"><br>**⌘K palette:** jump to any model or action | <img src="docs/screenshots/permissions-dark.png" alt="Group permissions"><br>**Groups & permissions:** staff see what their groups allow |
| <img src="docs/screenshots/german-light.png" alt="Admin in German"><br>**i18n:** English, German and Spanish out of the box | <img src="docs/screenshots/blog-post-light.png" alt="Blog post with comments"><br>**Your site:** public resources and forms, moderated comments |
| <img src="docs/screenshots/setup.png" alt="First-run setup wizard"><br>**First run:** clone, install, dev, create your admin | <img src="docs/screenshots/posts-list-dark.png" alt="List view in dark mode"><br>**Light and dark**, in Knit's own terracotta |

## Documentation

| | |
| --- | --- |
| **Start** | [Getting started](docs/getting-started.md) · [Development environment](docs/development.md) · [Django → Knit](docs/django.md) · [How Knit works](docs/architecture.md) |
| **Build** | [Models & data](docs/models.md) · [Admin](docs/admin.md) · [Resources & forms](docs/resources.md) · [Auth & permissions](docs/auth.md) · [Email](docs/email.md) · [Files](docs/files.md) |
| **Batteries** | [Internationalization](docs/i18n.md) · [Background tasks](docs/tasks.md) · [Realtime](docs/realtime.md) · [Cache, messages & humanize](docs/utilities.md) · [Sitemaps & feeds](docs/sitemaps-and-feeds.md) · [Security](docs/security.md) |
| **Operate** | [Rendering modes](docs/rendering.md) · [Logging](docs/logging.md) · [Testing](docs/testing.md) · [`manage` CLI](docs/cli.md) · [Configuration](docs/configuration.md) · [Deployment](docs/deployment.md) · [Troubleshooting](docs/troubleshooting.md) |
| **Agents** | [Working with AI agents](docs/ai-agents.md) · [AGENTS.md](AGENTS.md) |

## Everyday commands

```bash
pnpm dev                                   # dev server (applies migrations, prints the admin URL)
pnpm manage startapp shop                  # new app (layer) wired into the project
pnpm manage makemigrations --name add_x    # after changing a schema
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
