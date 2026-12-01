# Changelog

All notable changes to Knit are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.3.2] - 2026-12-01

### Fixed

- **Core compiles under strict TypeScript settings.** Projects that turn on `exactOptionalPropertyTypes`, `noPropertyAccessFromIndexSignature`, `noUncheckedIndexedAccess` or `noImplicitOverride` no longer get type errors from inside `@knit-framework/core` (Nuxt type-checks the layer as part of the project). CI now packs the packages, generates a project with the examples, and typechecks, checks and builds it with those settings on (`scripts/verify-packages.mjs`).
- **Releases can't leave the CLI without its core.** The Release workflow publishes `@knit-framework/core` first, waits until npm really serves it (pnpm reports success even when npm only stages a release for approval), then publishes the CLI and `create-knit`, and fails unless all three are installable at the tagged version.
- Links in the guides bundled with `@knit-framework/core` that point outside `docs/` (changelog, examples, tests, screenshots) now go to GitHub instead of missing files.
- `create-knit` no longer ships a dotenv file in its package (pnpm 13 refuses to pack them): the Docker `.env.production.example` is stored under another name and restored when the project is created.

## [0.3.1] - 2026-12-01

### Security

- **The health endpoint no longer describes the deployment to anyone.** `/api/_framework/health` returns `{ "ok": true }` to anonymous visitors in production; the database version, layers and table names are shown only to signed-in staff and superusers, and under `nuxt dev`. It now answers 503 `{ "ok": false }` when the database is down, so load balancers and Docker's `HEALTHCHECK` see the outage.

## [0.3.0] - 2026-12-01

### Distribution

- **Knit is on npm.** `@knit-framework/core` (the core layer) and `@knit-framework/cli` (the `knit` command behind `pnpm manage`) are published packages, released together with `create-knit`.
- **`pnpm create knit my-app`** scaffolds a project: the web app, agent files (`AGENTS.md`, `.mcp.json`, skills), Docker setup and, optionally, the example apps (`--examples` / `--no-examples`). It installs dependencies and writes the initial migration.
- **Upgrades are `pnpm up "@knit-framework/*"`.** The new [Upgrading](docs/upgrading.md) guide covers migrating Knit's own tables and removing the example apps. `pnpm manage check` warns when Knit's packages are on different versions.
- **The `knit` key in a layer's `nuxt.config.ts` is typed in every project**, not only inside the Knit repository.
- **Releases** run from a version tag: `scripts/set-version.mjs` sets one version on all packages, and the Release workflow tests them and publishes through npm trusted publishing (no stored token, with provenance).

### Fixed

- **Scheduled tasks run once with several processes.** Every server instance (and `manage worker`) ran the cron schedule, so a scheduled task ran once per process. Each due run is now claimed in the new `knit_task_schedule` table first. Run `pnpm manage migrate` to create it; until then Knit warns and keeps the old behaviour.
- **Concurrent migrations on Postgres.** Applying migrations (on server start or with `manage migrate`) now holds a Postgres advisory lock, so replicas starting together no longer race. `manage migrate` uses the same code as the server instead of drizzle-kit.
- **Builds can run anywhere.** Migrations are bundled into `.output` (Nitro server assets), and relative data paths (`.data/pglite`, uploads, file cache) resolve at runtime against the folder holding `.output`, instead of absolute paths from the build machine. `NUXT_FRAMEWORK_MIGRATIONS_DIR` reads a folder instead. The Docker image no longer copies the migrations folder.
- **`manage` and the server agree on a relative `NUXT_FRAMEWORK_DATA_DIR`** (both resolve it against the app folder).
- **Schema clashes fail loudly.** Two layers exporting the same name or defining the same table used to drop one silently from the merged schema. The server and `manage` now stop with a list of problems.
- **`makemigrations` works with layers that import Knit's logger** (for example through `broadcastModel`). The pretty log transport's CommonJS build broke drizzle-kit; it is now registered by the server and the CLI instead of imported by the logger.

### Developer experience

- **Errors say what to do.** Known errors get a hint in the server log and in `manage`: a relational query without `relations()`, a missing table or column (run `makemigrations`, then restart `pnpm dev`).
- **The admin dashboard survives an unmigrated model.** A registered model without a table is marked "Table missing" instead of failing the whole dashboard with a 500, and `pnpm dev` warns about it at startup.
- **`pnpm manage check` checks more:** admin options that name unknown fields (`listDisplay: unknown field "in_stock" (did you mean "inStock"?)`, also warned by `registerAdminModel()`), schema clashes and table prefixes, and layer folders missing from `extends`.
- **`makemigrations` refuses a schema the server would reject** (clashes, missing app prefix), instead of writing a migration first.
- **A broken custom command no longer breaks `manage --help`.** It is listed as "failed to load" with the reason.
- **Quieter, consistent logs:** BetterAuth's lines go through Knit's logger, its "Base URL is not set" warning is dropped in dev (`check --deploy` covers production), and every Knit log and error uses the `knit:` prefix.
- **Getting started:** the guide defines the `relations()` its query uses, and says what to do with the starter model and command.

### Migrations workflow

- **`makemigrations --check`** exits 1 when the schema has changes without a migration (for CI), and **`--dry-run`** prints the SQL it would write. Neither touches the migrations folder.
- **`removemigration [name]`** deletes the newest migration (SQL, snapshot, journal entry) when it hasn't been applied, the undo for an accidental `makemigrations`. Applied migrations are refused: migrations only go forward.
- **`migrate --plan`** lists pending migrations and their statements without applying them.
- **Migration commands work while `pnpm dev` runs.** With PGlite, `migrate`, `showmigrations`, `removemigration` and `check` go through the running dev server (a dev-only, token-protected endpoint; the dev server writes `.data/pglite.dev.json`). Other database commands still need it stopped.
- **No terminal, no stack trace.** When drizzle-kit has to ask about a rename and runs without a terminal (CI, agents), `makemigrations` fails with one line saying what to do.

### Agent experience

- **The project describes itself.** `pnpm manage describe` summarises apps, models (columns, foreign keys, `with:` relations, permissions), admin, resources (URLs, fields, permission rules), tasks, channels, pages, API routes, commands and migrations; `--json` prints it as one stable document.
- **`knit` MCP server** (`pnpm -s manage mcp`, preconfigured for Claude Code, Cursor and VS Code). Read-only tools: `knit_describe`, `knit_model`, `knit_check`, `knit_migrations`, `knit_pending_migration_sql`, `knit_sqlmigrate`, `knit_docs`.
- **`--json` output** for `check`, `showmigrations` and `runtask`.
- **`AGENTS.md` is now for building apps**, short and task-focused. Framework internals moved to `packages/core/AGENTS.md`.
- **Claude Code skills** `knit-add-model` and `knit-add-api`, an `llms.txt` index, and a full [Working with AI agents](docs/ai-agents.md) guide.

### Changed

- **App labels.** Each layer has app labels (Django: `AppConfig.label`): `knit: { app: 'blog' }` in its `nuxt.config.ts`, or the layer name in snake_case. Every table must be named `<label>_<model>`, labels may contain `_` (`shop_orders_item` → `shop_orders.change_item`), and two layers can't share a label. `startapp` sets the label. Previously the app was the text before the first `_`, which mislabelled multi-word apps.


## [0.2.0] - 2026-11-30

### Added
- **Realtime:** `defineChannel` (pattern channels, permission rules, per-subscriber filters), `publish()` from any process, Server-Sent Events and WebSocket transports, `broadcastModel()` after commit (`atomic()` / `onCommit()`), Postgres LISTEN/NOTIFY backend, `useRealtime()` / `useRealtimeModel()`. Blog comments update live.
- **Rendering modes:** opt out of SSR per layer (`knit: { spa: true }`), per path (`routeRules`) or per page (`defineRouteRules({ ssr: false })`); `example-dashboard` SPA layer.
- **Docker:** `docker-compose.yml` with Postgres and Mailpit for development (optional app container), and a production image (`docker/Dockerfile`, runtime and `tools` targets) with `docker/docker-compose.prod.yml`.
- **Docs:** development environment guide (native, native + Docker services, all in Docker), Docker deployment, rendering modes, realtime; README section on apps as Nuxt layers.

### Fixed
- A literal `{…}` in a translation string broke that whole language; every locale file is now compiled in tests.
- Health checks no longer produce request log lines.

## [0.1.0] - 2026-11-30

The first public release: Django's batteries for TypeScript, on Nuxt 4.

### Apps, models and data
- Apps are Nuxt layers; `pnpm manage startapp` scaffolds one and adds it to the project.
- Models are Drizzle tables. Every app's schema merges into one typed `useDB()`.
- `useModel(table)`: validated create/update/delete, `get`/`find`/`paginate`, `defineModelMeta` (ordering, validators, `clean()`), and `pre/post_save` and `pre/post_delete` signals, in transactions.
- PGlite (embedded Postgres) by default; Postgres servers via `DATABASE_URL`.
- Migrations with `makemigrations` / `migrate` / `showmigrations` / `sqlmigrate`; dev applies pending migrations automatically.
- `fileColumn()` file fields with disk or S3 storage.

### Admin
- Generated from your tables: search, list filters, date hierarchy, sorting, pagination, bulk actions, object actions, CSV/JSON export.
- Forms with fieldsets, help text, slug prepopulation, tabular inlines, many-to-many, raw-id fields, file uploads, list-editable fields, "View on site".
- Change history (`LogEntry`), Recent actions, per-object history.
- User tools: set password, ban/unban, sign out everywhere, impersonate.
- ⌘K command palette, light and dark mode, Knit's own terracotta palette.
- First-run setup wizard at `/admin/setup`.

### Auth
- BetterAuth: email/password, verification, password reset, rate limiting, sessions, impersonation.
- Django-style superusers, staff, groups and per-model permissions; `requirePermission`, `hasPerm`, `useAuth().can()`.
- `/accounts/*` pages: login, signup, logout, password reset and change, email verification, profile.

### Public APIs and forms
- `defineResource(table, …)`: REST endpoints with per-action permission rules, row-level scoping and write hooks; OpenAPI 3.1 document.
- `useResource()` composable and `<KnitModelForm>` (Django's ModelForm).

### Batteries
- Background tasks (`defineTask`, `enqueue`, cron, database queue with retries, `manage worker`).
- Cache, flash messages, email (console/SMTP/memory mailers), sitemaps, RSS/Atom feeds, humanize helpers.
- Security: CSRF guard, security headers, per-request CSP nonces, `manage check --deploy`.
- Logging with LogLayer: pretty in development, JSON in production, request logs, secret redaction.
- Internationalization: English, German and Spanish; per-app locale files.

### Tooling
- `manage` CLI: `startapp`, migrations, `createsuperuser`, `changepassword`, `shell`, `dbshell`, `dumpdata`/`loaddata`/`flush`, `seed`, `inspectdb`, `check`, `test`, `worker`, `runtask`, `clearcache`, `sendtestemail`, plus custom per-app commands.
- Testing: `createTestDatabase`, `defineFactory`, `createTestClient`, Vitest unit and e2e projects, CI workflow.
- `AGENTS.md` and MCP servers (Nuxt, Nuxt UI, BetterAuth) for coding agents; guides in `docs/`.

[Unreleased]: https://github.com/3ig/knit/compare/v0.3.2...HEAD
[0.3.2]: https://github.com/3ig/knit/compare/v0.3.1...v0.3.2
[0.3.1]: https://github.com/3ig/knit/compare/v0.3.0...v0.3.1
[0.3.0]: https://github.com/3ig/knit/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/3ig/knit/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/3ig/knit/releases/tag/v0.1.0
