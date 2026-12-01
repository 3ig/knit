# Django → Knit

Every Django concept and where it lives in Knit. If you know Django, start here.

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
| `<app>/management/commands/*.py` | `<layer>/commands/*.ts` with `defineManageCommand()` |
| `admin.py` + `admin.site.register` | `admin.ts` + `registerAdminModel(table, { ... })` |
| `list_display`, `list_filter`, `date_hierarchy`, `actions`, `fieldsets`, `inlines`, `list_editable`, `raw_id_fields`, `filter_horizontal`, `view_on_site` | Same options in camelCase (`listFilter`, `dateHierarchy`, …) |
| `ModelForm`, generic views, DRF `ModelViewSet` / permissions | `<KnitModelForm>`, `defineResource(table, { permissions, scope, beforeCreate })`, `useResource()`, `/api/r/openapi.json` |
| Admin `LogEntry` / object history | `admin_log_entry`, "Recent actions" and per-object History pages |
| `createsuperuser` / `changepassword` | `pnpm manage createsuperuser` / `changepassword` (or the `/admin/setup` wizard) |
| `request.user`, `@login_required` | `requireAuth(event)`, `definePageMeta({ middleware: 'auth' })` |
| `is_staff` / `is_superuser`, `@staff_member_required` | Roles `staff` / `admin`, `requireStaff(event)`, `requireSuperuser(event)` |
| `Group`, `Permission`, `user.has_perm()`, `@permission_required` | `hasPerm(user, 'blog.change_post')`, `requirePermission(event, perm)`, `useAuth().can(perm)` |
| `django.contrib.auth.urls` (login, signup, password reset…) | `/accounts/*` pages |
| `send_mail`, `MAILERS`, `sendtestemail` | `sendMail()`, `NUXT_MAIL_*`, `pnpm manage sendtestemail` |
| `gettext`, `LANGUAGES`, `LocaleMiddleware`, `set_language` | `t()` / `$t()`, `i18n/locales/<code>.json` in any layer, `knit_locale` cookie, `<KnitLocaleSelect>` |
| Tasks framework (6.0), cron | `defineTask()`, `enqueue()`, `pnpm manage worker` / `runtask`, `schedule: '0 * * * *'` |
| Django Channels: consumers, groups, `group_send`, channel layers | `defineChannel()` in `server/channels/*.ts`, `publish()`, `broadcastModel()`, `useRealtime()`; SSE or WebSocket, memory or Postgres LISTEN/NOTIFY ([Realtime](realtime.md)) |
| `transaction.atomic`, `transaction.on_commit` | `atomic(db, fn)`, `onCommit(db, fn)` from `@knit-framework/core/models` |
| `logging` / `LOGGING`, `django.request` | `useLogger()`, `useRequestLogger(event)` (LogLayer), `NUXT_KNIT_LOG_*` |
| Cache framework | `cached(key, fn, { ttl })`, `useCache()`, `pnpm manage clearcache` |
| Messages framework | `flash(event, { type, title })` → toast on the next page |
| `SecurityMiddleware`, CSRF, clickjacking, CSP (6.0) | Built in: Origin/`Sec-Fetch-Site` CSRF guard, security headers, per-request CSP nonces |
| Sitemaps, syndication feeds, `humanize` | `defineSitemap()`, `defineFeed()`, `naturaltime()` / `intcomma()` / … |
| `TestCase`, test client, `manage.py test` | `createTestDatabase()`, `createTestClient()`, `defineFactory()`, `pnpm test` |
| Server-rendered templates vs. a JS frontend | SSR by default; `knit: { spa: true }` per layer, `defineRouteRules({ ssr: false })` per page, `routeRules` for prerender/caching |
| URLs, views, templates, middleware, static files | Nuxt: file-based pages and API routes, Vue components, route/server middleware, `public/` |

What you get:
- **One typed database for the whole project.** Every layer's schema is merged into a single `useDB()`, so relational queries across apps are fully typed.
- **A real admin.** It reads your Drizzle tables and builds list views, forms, validation (drizzle-zod), foreign-key pickers and REST endpoints from them. Superusers see everything; staff see what their groups and permissions allow.
- **Auth that's already wired.** BetterAuth with email/password, email verification, password reset, rate limiting, sessions and the admin plugin (roles, bans, impersonation), plus Django-style groups and permissions and ready-made `/accounts/*` pages.
- **Email.** `sendMail()` with console (dev), SMTP and in-memory mailers.
- **The rest of the batteries.** Background tasks with a worker and cron, realtime channels (SSE and WebSocket), cache, flash messages, file uploads (local disk or S3), sitemaps and feeds, security headers with CSRF and CSP, and a test framework with factories.
- **Built for agents.** The repo includes `AGENTS.md` and MCP servers for Nuxt, Nuxt UI and BetterAuth. Strict types throughout mean mistakes fail at compile time.

## See also

- [Getting started](getting-started.md)
- [Models & data](models.md)
- [Admin](admin.md)
