# Coming from Django

Every Django concept and where it lives in Knit. If you know Django, start here: find the thing you would reach for, then follow the link to the guide that describes it.

Knit borrows Django's shape: a project made of apps, models with migrations, a generated admin, users with groups and permissions, and a `manage` command. The parts are different. Apps are [Nuxt layers](https://nuxt.com/docs/getting-started/layers), models are Drizzle tables, auth is BetterAuth, and pages are Vue components.

## Apps and project layout

A Django app is a Nuxt layer in `layers/<app>`. The project (`apps/web`) lists its apps in `extends`, the way `INSTALLED_APPS` does. `@knit-framework/core` is itself a layer and plays the role of `django.contrib`: it brings the admin, auth and the account pages.

| Django | Knit |
| --- | --- |
| `startapp blog` → `blog/` | `pnpm manage startapp blog` creates a Nuxt layer in `layers/blog` |
| `INSTALLED_APPS` | `extends: [...]` in `apps/web/nuxt.config.ts`; the order decides which layer wins |
| `django.contrib` apps | `@knit-framework/core`, the first entry in `extends` |
| `AppConfig.label` | `knit: { app: 'shop' }` in the layer's `nuxt.config.ts` (default: the layer name in snake_case) |
| `<app>_<model>` table names | The same: every table is `<label>_<model>`, e.g. `shop_product` |
| A reusable app (a Python package) | A layer is a folder with a `package.json`; publish it to npm and add it to `extends` |
| Template overriding | Define a page, component or translation with the same name in `apps/web`; it replaces the one from an app or from core |
| URLs, views, templates, middleware, static files | Nuxt: file-based pages and API routes, Vue components, route/server middleware, `public/` |
| `settings.py` | `apps/web/nuxt.config.ts` and env vars in `apps/web/.env` ([Configuration](configuration.md)) |

What goes where inside an app:

| Django | Put this in a layer | Knit turns it into |
| --- | --- | --- |
| `models.py` | `server/database/schema.ts` | Tables merged into one typed `useDB()`, migrations, `useModel` |
| `admin.py` | `admin.ts` | Admin screens, discovered at startup (like `admin.autodiscover()`) |
| DRF viewsets | `server/resources/*.ts` | Public REST APIs + OpenAPI |
| Tasks | `server/tasks/*.ts` | Background and cron jobs |
| Channels consumers | `server/channels/*.ts` | Realtime channels over SSE / WebSockets |
| `management/commands/` | `commands/*.ts` | `pnpm manage <name>` |
| Fixtures / data migrations | `server/database/seed.ts` | `pnpm manage seed` |
| `templates/`, views | `app/pages/**`, `app/components/**` | Routes and components (plain Nuxt) |
| `locale/` | `i18n/locales/*.json` | Translations, including model names |
| `tests.py` | `test/*.test.ts` | Picked up by `pnpm test` |
| — | `knit: { spa: true }` in `nuxt.config.ts` | The app's pages render client-side |

Guides: [Getting started](getting-started.md), [How Knit works](architecture.md).

## Models and data

`useModel(table)` is the model layer: the manager, `save()` and `full_clean()` in one service.

| Django | Knit |
| --- | --- |
| `models.py` | `server/database/schema.ts`: plain Drizzle tables |
| `FileField` | `fileColumn()` |
| `makemigrations` / `migrate` / `showmigrations` / `sqlmigrate` | `pnpm manage makemigrations` / `migrate` / `showmigrations` / `sqlmigrate` |
| `Model.objects`, `save()`, `full_clean()` | `useModel(table)`: validated `create` / `update`, `get`, `find`, `paginate`… |
| `class Meta`, `validators=`, `clean()` | `defineModelMeta(table, { ordering, validators, clean })` |
| `pre_save` / `post_save` / `pre_delete` / `post_delete` | `signals.preSave.connect(table, handler)` … |
| `transaction.atomic`, `transaction.on_commit` | `atomic(db, fn)`, `onCommit(db, fn)` from `@knit-framework/core/models` |
| `DATABASES` (sqlite3 → postgresql) | PGlite by default; `DATABASE_URL=postgres://…` for a Postgres server |
| Migrations of `contrib` apps | Knit's own tables (`auth_*`, `admin_log_entry`, `knit_task*`) are part of your project's migrations ([Upgrading](upgrading.md)) |
| `dumpdata` / `loaddata` / `flush`, data seeding | `pnpm manage dumpdata` / `loaddata` / `flush` / `seed` |
| Fixture format `[{ model, pk, fields }]` | The same format. `loaddata` skips signals and validation, like a raw save |

Guide: [Models & data](models.md).

## Admin

| Django | Knit |
| --- | --- |
| `admin.py` + `admin.site.register` | `admin.ts` + `registerAdminModel(table, { listFilter, actions, inlines, … })` |
| `admin.autodiscover()` | Every layer's `admin.ts` is imported at startup |
| Admin `LogEntry` / object history | `admin_log_entry`, "Recent actions" and per-object History pages |

`ModelAdmin` options keep their names, in camelCase:

| Django | `registerAdminModel` option |
| --- | --- |
| `verbose_name` / `verbose_name_plural` | `label`, `labelPlural` |
| App label (the index section) | `group` |
| `list_display` | `listDisplay` |
| `search_fields` | `searchFields` |
| `ordering` | `ordering` |
| `readonly_fields` | `readonlyFields` |
| `exclude` | `exclude` |
| `__str__` | `displayField` |
| `list_per_page` | `perPage` |
| `formfield_overrides` | `widgets` |
| `help_text` | `help` |
| `prepopulated_fields` | `prepopulatedFields` |
| `has_add_permission` / `has_change_permission` / `has_delete_permission` | `permissions: { create, update, delete }` |
| `Meta.permissions` | `customPermissions` |
| `fields` | `fields` |
| `fieldsets` | `fieldsets` |
| `list_filter` | `listFilter` |
| `date_hierarchy` | `dateHierarchy` |
| `list_editable` | `listEditable` |
| `actions` | `actions` |
| Object tools | `objectActions` |
| `inlines` (`TabularInline`) | `inlines: [tabularInline(…)]` |
| `ManyToManyField` + `filter_horizontal` | `manyToMany: [manyToMany(…)]` |
| `raw_id_fields` | `rawIdFields` |
| `autocomplete_fields` | `autocompleteFields` (already the default for every foreign key) |
| `view_on_site` | `viewOnSite` |

`slug` (the URL segment) and `icon` have no Django counterpart.

Guide: [Admin](admin.md).

## APIs and forms

`defineResource` covers what Django REST Framework's `ModelViewSet` does, and `<KnitModelForm>` covers `ModelForm`.

| Django / DRF | Knit |
| --- | --- |
| `ModelForm`, generic views, DRF `ModelViewSet` / permissions | `<KnitModelForm>`, `defineResource(table, { permissions, scope, beforeCreate })`, `useResource()`, `/api/r/openapi.json` |
| `ModelViewSet` + `router.register('comments', …)` | `defineResource(table, { slug: 'comments' })` in `<layer>/server/resources/*.ts` |
| `Serializer.Meta.fields` / `exclude` / `read_only_fields` | `fields` / `exclude` / `readonlyFields` |
| `Serializer.to_representation()` | `serialize(row, ctx, prefetched)` |
| `queryset.prefetch_related(...)` | `prefetch(rows, ctx)` (runs once per response, result passed to `serialize`) |
| `get_queryset()` (row-level filtering) | `scope(ctx) => where` on a resource, or a model policy's `scope` everywhere ([Row-level permissions](permissions.md)) |
| `perform_create()` / `perform_update()` | `beforeCreate(data, ctx)` / `beforeUpdate(data, ctx)` |
| `permission_classes`, `has_object_permission()` | `permissions: { list, retrieve, create, update, delete }` (functions see `ctx.row`); for every consumer at once, a model policy's `change`/`delete` rules |
| `AllowAny` / `IsAuthenticated` / `IsAdminUser` / `DjangoModelPermissions` | `'public'` / `'authenticated'` / `'staff'` / `'blog.add_comment'` |
| `SearchFilter.search_fields` | `searchFields` → `?q=` |
| django-filter `filterset_fields` | `filterFields` → `?postId=3`, `?createdAt__gte=2026-01-01` |
| `OrderingFilter.ordering_fields` / `ordering` | `orderingFields` / `ordering` → `?sort=-createdAt,id` |
| `PageNumberPagination.page_size` / `max_page_size` | `perPage` / `maxPerPage` → `?page=2&perPage=50` |
| drf-spectacular schema | `GET /api/r/openapi.json` (OpenAPI 3.1) and `GET /api/r/docs` |
| `ModelForm` | `<KnitModelForm resource="…">` |
| `forms.Field` widget | `<KnitFieldInput :field :choices-url>` |
| `ModelChoiceField(queryset=…)` | `relation` widget, options from `_choices/<field>` through the target's resource |

Guide: [Resources & forms](resources.md).

## Auth and permissions

Knit has what `django.contrib.auth` has: users, staff, superusers, groups, permissions and ready-made account pages. Permissions are addressed the same way, `<app>.<codename>` (`blog.change_post`).

| Django | Knit |
| --- | --- |
| `createsuperuser` / `changepassword` | `pnpm manage createsuperuser` / `changepassword` (or the `/admin/setup` wizard) |
| `request.user`, `@login_required` | `requireAuth(event)`, `definePageMeta({ middleware: 'auth' })` |
| `is_superuser` | Role `admin` (`auth_user.role`): implicitly holds every permission |
| `is_staff`, `@staff_member_required` | Role `staff`, `requireStaff(event)`; `requireSuperuser(event)` for superusers |
| `is_active = False` | A banned user: no permissions at all |
| `Group`, `Permission`, `user.has_perm()`, `@permission_required` | `hasPerm(user, 'blog.change_post')`, `requirePermission(event, perm)`, `useAuth().can(perm)` |
| `create_permissions` after `migrate` | At startup, Knit creates `view`, `add`, `change` and `delete` permissions for every registered admin model, plus its `customPermissions` |
| `django.contrib.auth.urls` (login, signup, password reset…) | `/accounts/*` pages |

Guide: [Auth & permissions](auth.md).

## Internationalization

| Django | Knit |
| --- | --- |
| `USE_I18N`, `LANGUAGES`, `LANGUAGE_CODE` | `i18n` in `packages/core/nuxt.config.ts` (`locales`, `defaultLocale: 'en'`) |
| `LocaleMiddleware` | Language detection on every request: the `knit_locale` cookie, then `Accept-Language`, then English. No URL prefixes (`strategy: 'no_prefix'`) |
| `set_language` view + language form | `<KnitLocaleSelect />` and the **Language** submenu in the admin user menu. Switches without a reload and stores the choice in the `knit_locale` cookie |
| `gettext` / `{% translate %}` | `t('knit.admin.list.search', { modelsLower })` in script, `$t(...)` in templates |
| `ngettext` / `{% blocktranslate count=n %}` | Pipe-separated plural forms, `"{count} post \| {count} posts"`, called as `t(key, { count: n(count) }, count)` |
| `{% blocktranslate %}` with markup | `<i18n-t keypath="…">` with named slots |
| `locale/<lang>/LC_MESSAGES/django.po` per app | `<layer>/i18n/locales/<code>.json` per layer, merged across layers |
| `verbose_name` / `verbose_name_plural` translations | `knit.models.<slug>.label` / `.labelPlural` |
| `{% get_current_language %}` | `useI18n().locale` |

Guide: [Internationalization](i18n.md).

## Tasks

Knit's background tasks follow the Tasks framework from Django 6.0: define a task, enqueue it, run a worker.

| Django | Knit |
| --- | --- |
| `@task` | `defineTask()` in `<layer>/server/tasks/*.ts` |
| `task.enqueue()` | `enqueue()` |
| A task worker | `pnpm manage worker`; `pnpm manage runtask` runs one task now |
| cron, celery beat | `schedule: '0 * * * *'` on the task |

Guide: [Background tasks](tasks.md).

## Realtime

Knit's realtime support covers the parts of Django Channels most apps use (groups, `group_send`, consumers that check the user), without ASGI, Redis or consumer classes.

| Django Channels | Knit |
| --- | --- |
| Consumers, groups, `group_send`, channel layers | `defineChannel()` in `server/channels/*.ts`, `publish()`, `broadcastModel()`, `useRealtime()`; SSE or WebSocket, memory or Postgres LISTEN/NOTIFY |
| `routing.py` + a consumer per URL | One endpoint per transport (`/api/_realtime/sse`, `/api/_realtime/ws`); channels declared in `<layer>/server/channels/*.ts` |
| Groups (`group_add`, `group_discard`) | Channel names, e.g. `comments:post:3`; clients subscribe by name |
| `channel_layer.group_send(group, message)` | `publish(channel, event, data)`, from any server code, tasks and `manage` commands |
| `AuthMiddlewareStack`, checks in `connect()` | `defineChannel(name, { authorize })`, with the same rules as resource permissions |
| Per-consumer filtering in `group_*` handlers | `defineChannel(name, { filter })`, run per subscriber and message |
| `post_save` receiver that calls `group_send` | `broadcastModel(table, { channel })` |
| `transaction.on_commit` | `onCommit(db, fn)` from `@knit-framework/core/models` (used by `broadcastModel`) |
| Channel layers: in-memory, Redis | `NUXT_KNIT_REALTIME_BACKEND=memory` (default) or `postgres` (LISTEN/NOTIFY) |
| `AllowedHostsOriginValidator` | Built in: the WebSocket `Origin` must be a trusted origin |

Guide: [Realtime](realtime.md).

## Email, cache, messages, files

| Django | Knit |
| --- | --- |
| `django.core.mail.send_mail`, `MAILERS` (6.1), `sendtestemail` | `sendMail()`, `NUXT_MAIL_*`, `pnpm manage sendtestemail` |
| Cache framework | `cached(key, fn, { ttl })`, `useCache()`, `pnpm manage clearcache` |
| Messages framework | `flash(event, { type, title })` → toast on the next page |
| `FileField`, storages | `fileColumn()`; local disk or S3 (`NUXT_KNIT_STORAGE_DRIVER`) |
| `MEDIA_URL` | `GET /api/_knit/files/<key>`: public, like media files. Keys are UUID paths |

Guides: [Email](email.md), [Cache, messages & humanize](utilities.md), [Files & uploads](files.md).

## Sitemaps, feeds and humanize

| Django | Knit |
| --- | --- |
| `django.contrib.sitemaps` | `defineSitemap()` → `/sitemap.xml` |
| Syndication feeds | `defineFeed()`: RSS and Atom |
| `django.contrib.humanize` | `naturaltime()` / `intcomma()` / … from `shared/utils/humanize.ts`, auto-imported |

Guides: [Sitemaps & feeds](sitemaps-and-feeds.md), [Cache, messages & humanize](utilities.md).

## Security

| Django | Knit |
| --- | --- |
| `SecurityMiddleware`, CSRF, clickjacking protection, CSP (6.0) | Built in and on by default: Origin/`Sec-Fetch-Site` CSRF guard, security headers, per-request CSP nonces |
| `check --deploy` | `pnpm manage check --deploy` |

Guide: [Security](security.md).

## Testing

| Django | Knit (`@knit-framework/core/testing`) |
| --- | --- |
| `TestCase`, test client, `manage.py test` | `createTestDatabase()`, `createTestClient()`, `defineFactory()`, `pnpm test` |
| `TestCase` test database | `createTestDatabase({ schema })`: a fresh in-memory PGlite with your migrations applied. `reset()` truncates; `close()` disposes |
| model_bakery / factory_boy | `defineFactory(table, n => defaults)` → `build()`, `create(db)`, `createMany(db, n)`, all typed against the table |
| `django.test.Client` + `force_login` | `createTestClient(baseURL)` → `get/post/patch/delete` with a cookie jar, plus `signIn(email, password)` |
| `LiveServerTestCase` | `@nuxt/test-utils/e2e` `setup({ rootDir })` builds and boots the real app |

Guide: [Testing](testing.md).

## Logging

| Django | Knit |
| --- | --- |
| `logging` / `LOGGING`, `django.request` | `useLogger()`, `useRequestLogger(event)` (LogLayer), `NUXT_KNIT_LOG_*` |
| `logging.getLogger(__name__)` | `useLogger('billing')` (server) / `getLogger('billing')` (anywhere, incl. CLI and tasks) |
| `LOGGING` dict (handlers, formatters, levels) | `NUXT_KNIT_LOG_LEVEL` / `NUXT_KNIT_LOG_FORMAT` (or `runtimeConfig.knit.log`) |
| `request` in log records | `useRequestLogger(event)`: every line carries `requestId`, `method`, `path`, `userId` |
| `django.request` logger | One line per request (status, duration) and every unhandled 5xx with its stack |

Guide: [Logging](logging.md).

## Rendering

Django renders templates on the server, which is Knit's default. A Django project that bolts a JavaScript SPA onto one URL is Knit's `knit: { spa: true }` layer, but with shared components, auth and types.

| Django | Knit |
| --- | --- |
| Server-rendered templates vs. a JS frontend | SSR by default; `knit: { spa: true }` per layer, `defineRouteRules({ ssr: false })` per page, `routeRules` for prerender/caching |

Guide: [Rendering modes](rendering.md).

## CLI

`pnpm manage` is `manage.py`. Most commands keep their Django names.

| Django | Knit |
| --- | --- |
| `manage.py <command>` | `pnpm manage <command>` |
| `startapp` | `pnpm manage startapp` |
| `makemigrations` / `migrate` / `showmigrations` / `sqlmigrate` | `pnpm manage makemigrations` / `migrate` / `showmigrations` / `sqlmigrate` |
| `shell` / `dbshell` / `inspectdb` / `check [--deploy]` | `pnpm manage shell` / `dbshell` / `inspectdb` / `check [--deploy]` |
| `dumpdata` / `loaddata` / `flush` | `pnpm manage dumpdata` / `loaddata` / `flush`; `seed` runs each app's `server/database/seed.ts` |
| `createsuperuser` / `changepassword` | `pnpm manage createsuperuser` / `changepassword` |
| `sendtestemail` | `pnpm manage sendtestemail` |
| `manage.py test` | `pnpm test`, `pnpm manage test` |
| `<app>/management/commands/*.py` | `<layer>/commands/*.ts` with `defineManageCommand()` |
| Two apps define the same command | The first layer in `extends` order (core, feature layers, the app) wins; built-in names can't be overridden |

Guide: [`manage` CLI](cli.md).

## What you get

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
