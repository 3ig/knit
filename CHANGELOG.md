# Changelog

All notable changes to Knit are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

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

[Unreleased]: https://github.com/3ig/knit/compare/v0.2.0...HEAD
[0.2.0]: https://github.com/3ig/knit/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/3ig/knit/releases/tag/v0.1.0
