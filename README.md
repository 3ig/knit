# Knit

**A batteries-included, Django-inspired meta-framework for TypeScript.**
Apps, models, an auto-generated admin, auth with groups and permissions, background tasks and a `manage` CLI, built on Nuxt 4, Nitro, Drizzle ORM, BetterAuth and Nuxt UI.

```bash
pnpm dlx giget@latest gh:3ig/knit my-app && cd my-app
pnpm install
pnpm dev                     # → open http://localhost:3000/admin
```

That's all. On first run, Knit creates the database and applies migrations, and `/admin` asks you to create the first admin account. No Docker, no database server, no `.env` file: Knit ships with **PGlite**, which is real Postgres compiled to WASM and stored in `apps/web/.data/pglite`. Switch to a Postgres server with `DATABASE_URL` when you need one. All settings are optional and documented in [`apps/web/.env.example`](apps/web/.env.example); copy it to `apps/web/.env` to change them.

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
| `TestCase`, `manage.py test` | `createTestDatabase`, `defineFactory`, `createTestClient`, `pnpm test` |

The full mapping is in **[Django → Knit](docs/django.md)**.

What you get:
- **One typed database for the whole project.** Every app's tables merge into a single `useDB()`, so relational queries across apps are fully typed.
- **A real admin.** Generated from your tables: list views with search, filters and date drill-down; forms with fieldsets, inlines, many-to-many and file uploads; bulk actions; CSV export; change history. Light and dark mode, a ⌘K command palette, and English, German and Spanish out of the box.
- **Public APIs and forms.** `defineResource()` turns a table into a permissioned REST API with row-level scoping and an OpenAPI document; `<KnitModelForm>` renders a validated form for it.
- **Auth that's already wired.** Email/password, verification, password reset, rate limiting, impersonation, plus Django-style groups and per-model permissions. Staff see only what their groups allow.
- **The rest of the batteries.** Background tasks with a worker and cron, cache, flash messages, file storage (disk or S3), sitemaps and feeds, security headers with CSRF protection and CSP, and [LogLayer](https://loglayer.dev) logging: pretty in dev, JSON in production, secrets redacted.
- **Tested and typed.** Strict TypeScript everywhere, a test framework with factories and an HTTP client, and CI out of the box.
- **Built for agents.** `AGENTS.md`, and MCP servers for Nuxt, Nuxt UI and BetterAuth, are configured for Claude Code, Cursor and VS Code.

## Documentation

| | |
| --- | --- |
| **Start** | [Getting started](docs/getting-started.md) · [Django → Knit](docs/django.md) · [How Knit works](docs/architecture.md) |
| **Build** | [Models & data](docs/models.md) · [Admin](docs/admin.md) · [Resources & forms](docs/resources.md) · [Auth & permissions](docs/auth.md) · [Email](docs/email.md) · [Files](docs/files.md) |
| **Batteries** | [Internationalization](docs/i18n.md) · [Background tasks](docs/tasks.md) · [Cache, messages & humanize](docs/utilities.md) · [Sitemaps & feeds](docs/sitemaps-and-feeds.md) · [Security](docs/security.md) |
| **Operate** | [Logging](docs/logging.md) · [Testing](docs/testing.md) · [`manage` CLI](docs/cli.md) · [Configuration](docs/configuration.md) · [Deployment](docs/deployment.md) · [Troubleshooting](docs/troubleshooting.md) |
| **Agents** | [Working with AI agents](docs/ai-agents.md) · [AGENTS.md](AGENTS.md) |

## Everyday commands

```bash
pnpm dev                                   # dev server (applies migrations, prints the admin URL)
pnpm manage startapp shop                  # new app (layer) wired into the project
pnpm manage makemigrations --name add_x    # after changing a schema
pnpm manage shell                          # REPL with db, every table and useModel
pnpm test                                  # unit + e2e tests
pnpm check                                 # project health check (add --deploy for production)
```

## Requirements

Node.js 22+ and pnpm 10+ (developed on Node 26 and pnpm 12).

## Stack

Nuxt 4 · Nitro · Vue 3 · Nuxt UI 4 · Tailwind CSS 4 · Drizzle ORM · drizzle-zod · Zod 4 · BetterAuth · PGlite · node-postgres · nodemailer · unstorage · LogLayer · citty · Vitest · TypeScript 6 (vue-tsc doesn't support TypeScript 7 yet)
