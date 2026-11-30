# AGENTS.md: working on Knit

Knit is a Django-inspired TypeScript meta-framework: Nuxt 4 layers act as Django "apps", Drizzle tables are the models, the admin is generated, and `manage` is the CLI. This file is for coding agents. `README.md` is for humans.

## Golden rules

1. **Verify before you claim.** Run `pnpm -r typecheck` after every change. For UI changes, run the app (`pnpm dev`) and look at it.
2. **Never edit generated files.** That means `.nuxt/**`, `apps/web/.framework/**` and `apps/web/server/database/migrations/**`. Change the source and regenerate (`pnpm manage makemigrations`).
3. **PGlite is single-process.** Stop the dev server before any `pnpm manage …` command. A `DatabaseLockedError` means it is still running.
4. **Use the MCP servers** for library APIs instead of guessing:
   - `nuxt-ui`: component props, slots, examples
   - `nuxt`: framework docs and modules
   - `better-auth`: auth APIs and plugins
5. **Install with `pnpm add <pkg>@latest`.** Don't hand-edit versions. One exception: TypeScript is pinned to 6.x, because vue-tsc/Volar don't support TypeScript 7 (the native compiler) yet.
6. Strict TypeScript, with no `any` and no `// TODO` stubs. Ship complete, working code.

## Map

| Path | What it is |
| --- | --- |
| `packages/core/nuxt.config.ts` | Core layer config: modules, runtimeConfig, aliases |
| `packages/core/kernel/schema-module.ts` | Nuxt module: discovers layer schemas and `admin.ts`, generates `#framework/schema` and `#framework/admin`, and declares the global `Framework.*` types |
| `packages/core/kernel/discover.ts` | Pure discovery and barrel rendering, shared with the CLI |
| `packages/core/server/database/schema.ts` | BetterAuth tables (`auth_*`), including the admin-plugin fields |
| `packages/core/server/lib/db.ts` | `createDatabase()` (PGlite, or node-postgres when `DATABASE_URL` is set), `FrameworkDatabase` (common pg-core type with `$backend` / `$client`), `closeDatabase()`, the PGlite-only cross-process lock |
| `packages/core/server/lib/models/` | `@framework/core/models`: `useModel(table)` service (`service.ts`), `defineModelMeta` + default-db registry on `globalThis` (`registry.ts`), `signals` (`signals.ts`), drizzle-zod write validation (`validation.ts`), `ValidationError` / `DoesNotExistError` (`errors.ts`), table helpers (`table.ts`) |
| `packages/core/server/lib/commands.ts` | `@framework/core/commands`: `defineManageCommand`, `defineSeed` and their context types |
| `packages/core/server/utils/models.ts` | Nitro auto-imports: `useModel` (bound to `useDB()`), `defineModelMeta`, `signals`, `ValidationError`, `DoesNotExistError` |
| `packages/core/server/lib/auth.ts` | `createAuth()` (BetterAuth + drizzle adapter + `admin()` plugin) and `hasRole` |
| `packages/core/server/database/schema.ts` | BetterAuth tables (`auth_*`), including the admin-plugin fields, plus `auth_group`, `auth_permission`, `auth_user_groups`, `auth_group_permissions`, `auth_user_permissions` |
| `packages/core/server/lib/db.ts` | `createDatabase()` (PGlite + Drizzle) and the cross-process lock |
| `packages/core/server/lib/auth.ts` | `createAuth()` (BetterAuth + drizzle adapter + `admin()` + `customSession` exposing `access`; reset/verification emails; rate limiting) and `hasRole` |
| `packages/core/server/lib/permissions/` | Groups & permissions: `syncPermissions`, `resolveAccess`, `userHasPerm(s)`, `set*`; pure rules in `shared/auth.ts` (`#framework/auth-types`) |
| `packages/core/server/lib/mail/` | `sendMail`, `configureMail`, `defineMailTemplate`, mailers `console` / `smtp` / `memory` / `custom`; `templates.ts` holds the auth emails |
| `packages/core/server/plugins/auth.ts` | Boot: configures mail from `runtimeConfig.mail`, syncs permissions, narrows admin index/`_meta` permissions to the current user (`beforeResponse`) |
| `packages/core/server/utils/permissions.ts` | `usePermissionsSynced`, `effectiveAdminPermissions`, `adminActionForRequest`, anti-escalation `assertCanGrantPermissions` |
| `packages/core/server/api/_framework/auth/` | Group/user permission endpoints behind `/admin/auth/**` |
| `packages/core/server/lib/admin/` | `registry.ts` (registerAdminModel), `introspect.ts` (table → field metadata), `validation.ts` (drizzle-zod) |
| `packages/core/server/lib/migrations.ts` | `migrationStatus` / `applyMigrations` / `readMigrationSql` (same bookkeeping table as drizzle-kit), on both backends, shared with the CLI |
| `packages/core/server/database/schema.ts` | BetterAuth tables (`auth_*`), including the admin-plugin fields, and `admin_log_entry` (admin history) |
| `packages/core/server/lib/db.ts` | `createDatabase()` (PGlite + Drizzle) and the cross-process lock |
| `packages/core/server/lib/auth.ts` | `createAuth()` (BetterAuth + drizzle adapter + `admin()` plugin) and `hasRole` |
| `packages/core/server/lib/admin/` | `registry.ts` (registerAdminModel + option types, `tabularInline`, `manyToMany`, `AdminActionError`), `introspect.ts` (table → field/filter/fieldset/inline metadata), `filters.ts` (search, `f.*` filters, date hierarchy, ordering), `related.ts` (inline + M2M saves), `log.ts` (admin history), `validation.ts` (drizzle-zod) |
| `packages/core/server/lib/migrations.ts` | `migrationStatus` / `applyMigrations` (same bookkeeping table as drizzle-kit), shared with the CLI |
| `packages/core/server/lib/setup.ts` + `server/api/_framework/setup.*` | First-run state (`ready` / `needs-admin` / `needs-migrations` / `disabled`) and first-admin creation |
| `packages/core/server/utils/ready.ts` + `server/middleware/00.framework-ready.ts` | Startup work (dev auto-migrate) that every request waits for; `frameworkToggle('dev'|'always'|'never')` |
| `packages/core/kernel/settings.ts` | Reads `framework` settings from package.json; one source of paths for the module and the CLI |
| `packages/core/server/utils/` | Auto-imported server helpers: `useDB`, `closeDB`, `useServerAuth`, `getAuthSession`, `requireAuth`, `requireAdmin`/`requireSuperuser`, `requireStaff`, `requireAdminAccess`, `requirePermission`, `hasPerm(s)`, `resolveAdminModel`, … |
| `packages/core/server/api/_admin/` | Generic admin REST endpoints |
| `packages/core/server/middleware/admin-guard.ts` | `/api/_admin/*`: admin access (superuser, or staff with any permission) plus the model permission for the HTTP method |
| `packages/core/shared/admin.ts` | Metadata types shared by server and UI (`#framework/admin-types`) |
| `packages/core/app/` | Admin UI: `layouts/admin.vue`, `pages/admin/**` (incl. `setup.vue` wizard), `components/admin/*`, `composables/useAuth.ts`, `composables/useAdmin.ts`, `middleware/admin-setup.global.ts` (runs first) + `admin.global.ts` |
| `packages/core/admin.ts` | Core's own admin registrations (users) |
| `packages/core/testing/` | `@framework/core/testing`: `createTestDatabase`, `defineFactory`, `createTestClient` |
| `vitest.config.ts`, `tsconfig.test.json` | Test projects (`unit`, `e2e`) and the typecheck config for test code (Nuxt's tsconfigs don't cover `test/`) |
| `packages/core/admin.ts` | Core's own admin registrations: users (with BetterAuth object actions: set password, ban/unban, sign out everywhere, impersonate) and the read-only log entries |
| `packages/cli/src/` | `manage` CLI (citty): `project.ts` (loads Nuxt config, layers and `<app>/.env`), `drizzle.ts` (generated drizzle-kit config), `database.ts` (opens the DB with the merged schema), `commands/*` (startapp, makemigrations, migrate, showmigrations, createsuperuser, shell, check) |
| `packages/core/app/` | Admin UI: `layouts/admin.vue`, `pages/admin/**` (incl. `setup.vue` wizard), `components/admin/*`, `composables/useAuth.ts` (incl. `can()`), `composables/useAdmin.ts`, `middleware/admin-setup.global.ts` (runs first) + `admin.global.ts`, named `auth`/`guest` middleware, `pages/accounts/**` (site auth views), `pages/admin/auth/**` (permission assignment) |
| `packages/core/admin.ts` | Core's own admin registrations (users, groups) |
| `packages/cli/src/` | `manage` CLI (citty): `project.ts` (loads Nuxt config, layers and `<app>/.env`), `drizzle.ts` (generated drizzle-kit config), `database.ts` (opens the DB with the merged schema), `commands/*` (startapp, makemigrations, migrate, showmigrations, createsuperuser, changepassword, sendtestemail, shell, check) |
| `layers/example-blog/` | Reference app: schema, `admin.ts`, an API route |
| `packages/cli/src/` | `manage` CLI (citty): `project.ts` (loads Nuxt config, layers and `<app>/.env`), `drizzle.ts` (generated drizzle-kit config), `database.ts` (opens the DB with the merged schema and binds it for `useModel`), `fixtures.ts` (dumpdata/loaddata format), `auth.ts` (CLI BetterAuth helpers), `custom-commands.ts` (discovers `<layer>/commands/*.ts`), `commands/*` (startapp, makemigrations, migrate, showmigrations, sqlmigrate, createsuperuser, changepassword, shell, dbshell, dumpdata, loaddata, flush, seed, inspectdb, check) |
| `layers/example-blog/` | Reference app: schema (with `defineModelMeta` + a signal), `admin.ts`, an API route, `server/database/seed.ts`, `commands/publishpost.ts` |
| `packages/core/kernel/platform.ts` + `platform-module.ts` | Discovers each layer's `server/tasks/*.ts` and `server/sitemaps/*.ts`, generates `#framework/tasks` / `#framework/sitemaps`, registers the `knit:scheduler` Nitro task (every minute via `scheduledTasks`), and types `ctx.db` in tasks |
| `packages/core/server/lib/security/` + `server/middleware/00.security.ts` + `server/plugins/knit-security.ts` + `app/plugins/knit-csp.server.ts` | Security headers, the origin-based CSRF guard for `/api/**`, and the nonce CSP (stamps rendered HTML and unhead tags) |
| `packages/core/server/lib/tasks/` | Tasks framework: `defineTask`, `enqueue`, the `knit_task` table (`schema.ts`, re-exported from core's schema), queue ops, worker and cron scheduler. `server/plugins/00.knit-tasks.ts` wires it into Nitro |
| `packages/core/server/lib/{cache,storage,sitemap,feeds}/` | Cache over unstorage, file storage + `fileColumn`, sitemap/feed rendering. Nitro wrappers are in `server/utils/{cache,storage,sitemap,feeds,flash,tasks,security}.ts` |
| `packages/core/shared/{files,flash}.ts`, `shared/utils/humanize.ts` | `StoredFile`, `FILE_WIDGET`, the flash cookie contract, and humanize filters (auto-imported on both sides) |
| `packages/core/app/components/KnitFileInput.vue`, `app/plugins/knit-flash.ts`, `app/composables/useFlash.ts` | File field input (`UFileUpload`) and flash toasts |
| `layers/example-blog/` | Reference app: schema, `admin.ts`, API routes, tasks (`server/tasks/blog.ts`), sitemap, RSS/Atom feeds, `/blog` pages |
| `apps/web/` | The consuming project; extends core and the layers |

## Commands

```bash
pnpm install
pnpm dev                                  # apps/web dev server
pnpm typecheck                            # core + cli + web + test code; must pass
pnpm test                                 # unit (~3 s) + e2e (~10 s, builds apps/web); must pass
pnpm manage test --unit                   # fast loop while iterating
pnpm --filter @framework/core typecheck   # core alone (as a standalone layer)
pnpm manage makemigrations --name <slug>  # after any schema change
pnpm manage migrate
pnpm manage startapp <name>
pnpm manage showmigrations
pnpm manage shell                         # REPL: db, tables, operators, useModel, signals; top-level await
pnpm manage dbshell -c 'select 1'         # SQL shell (or interactive)
pnpm manage seed                          # each layer's server/database/seed.ts
pnpm -s manage dumpdata example-blog > f.json && pnpm manage loaddata f.json
pnpm manage flush --noinput
DATABASE_URL=postgres://… pnpm manage migrate   # Postgres instead of PGlite
pnpm check                                # health check; start here when something is off
pnpm manage check --deploy                # production settings checks
pnpm manage runtask [name] [--payload '{…}'] [--enqueue]
pnpm manage worker [--burst]              # database task queue + cron (server must be stopped: PGlite)
pnpm manage clearcache
FRAMEWORK_SUPERUSER_PASSWORD=… pnpm manage createsuperuser --noinput --email a@b.c
pnpm manage changepassword a@b.c
pnpm manage sendtestemail a@b.c         # console mailer unless NUXT_MAIL_URL is set
```

The first-run path for a fresh clone must stay **`pnpm install && pnpm dev`, then open /admin**. If you change setup, check it on a clean copy: rsync the repo without `node_modules`, `.nuxt` and `.data` into a scratch directory, then run `pnpm install && pnpm dev`. Also run `pnpm build` and start `node apps/web/.output/server/index.mjs` with `NUXT_BETTER_AUTH_SECRET` set.

## Conventions

- **A new app** is always `pnpm manage startapp <name>`. It writes `package.json` (with `@framework/core` and the same `drizzle-orm` range as core), `nuxt.config.ts` (with `$meta.name`), `server/database/schema.ts`, `admin.ts` and `tsconfig.json`, then adds the layer to `apps/web` `extends`.
- **Tables** are named `<app>_<model>` with explicit snake_case column names. Each table needs exactly one single-column primary key for the admin to work.
- **Cross-app references** import the table directly, e.g. `import { user } from '@framework/core/schema'`.
- **Relations** are defined with `relations()` next to the tables, so that `useDB().query.x.findMany({ with })` works.
- **Writes go through `useModel(table)`** (validation, `clean()`, signals, transaction). Raw `useDB()` is for reads and bulk/maintenance work. Declare `defineModelMeta(...)` and signal receivers at the bottom of the layer's `server/database/schema.ts`, which both Nitro and `manage` load.
- **Custom management commands** go in `<layer>/commands/<name>.ts` with a default `defineManageCommand(...)`; seeds in `<layer>/server/database/seed.ts` with `defineSeed(...)`. Both import from `@framework/core/commands` / `@framework/core/models`, not from Nitro auto-imports.
- **Server code** uses auto-imports (`useDB`, `tables`, `requireAdmin`, …). Framework-agnostic code goes in `server/lib/` (importable by the CLI). Nitro-only helpers go in `server/utils/`.
- **Admin UI** uses Nuxt UI components only (check them via the `nuxt-ui` MCP) and semantic color tokens (`text-muted`, `bg-elevated`, `border-default`…). Never hardcode colors, so light and dark both work.
- **Permissions** are `<app>.<action>_<model>` (app = table prefix). Superuser = role `admin`, staff = role `staff`. Check on the server with `requirePermission(event, perm)` / `hasPerm(session, perm)`, and in the UI with `useAuth().can(perm)` (display only). Extra per-model permissions go in `registerAdminModel(table, { customPermissions })`; they are created at startup, no migration needed.
- **Email** goes through `sendMail()` / `defineMailTemplate()` from `@framework/core/mail`; never instantiate nodemailer directly.
- **Admin client helpers** are prefixed `admin*` (in `app/utils/admin-form.ts`) or live in `useAdmin*` composables, to avoid auto-import collisions with user apps.

## Gotchas (each one has bitten us)

- **Nitro tree-shaking:** Nitro treats modules as side-effect-free. `admin.ts` files exist only for their side effects, so the module adds them to `nitro.moduleSideEffects`. Any new side-effect-only import needs the same.
- **pnpm strict layout:** generated `.d.ts` files in `apps/web/.nuxt` can't resolve packages that `apps/web` doesn't depend on, and an unresolved type import silently becomes `any`. Reference types through core's own files instead (see `Framework.Database` in `schema-module.ts`).
- **drizzle-kit paths:** drizzle-kit wants paths relative to its working directory and won't create parent directories. `packages/cli/src/drizzle.ts` handles both.
- **Typed `$fetch`:** for `/api/_admin/${a}/${b}`, the route matcher can't tell `[id]` from `_meta`. Widen the URL to `string` for non-GET calls.
- **Layouts:** `apps/web/app/app.vue` must render `<UApp><NuxtLayout><NuxtPage /></NuxtLayout></UApp>`.
- **New layer files** (a schema or `admin.ts`) are picked up on restart. Restart `pnpm dev` after adding one.
- **Every layer runs `postinstall: nuxt prepare`.** A layer's `tsconfig.json` references its own `.nuxt/`, and Vite fails to transform the layer's files if that's missing. `startapp` adds the script and a `nuxt` devDependency.
- **Generated barrels must be valid JavaScript** (no `as const` and no type syntax). In `nuxt build` the build dir moves to `node_modules/.cache/nuxt/.nuxt`, which Nitro neither transpiles nor treats as having side effects. Whatever imports a generated barrel must also *use* its export at runtime, or production drops it (see `server/plugins/admin-registry.ts`).
- **Signal receivers and `clean()` must use the `db` they are given.** Model writes run in a transaction; on PGlite, querying the outer `useDB()` from inside it waits for the transaction to finish, which deadlocks.
- **Model errors are h3 errors by duck typing.** `ValidationError` / `DoesNotExistError` set a static `__h3_error__` flag so Nitro returns their status and `data.issues` in production. A plain `Error` subclass would be masked as a 500 "Server Error".
- **One drizzle-orm instance.** `pg` and `@types/pg` are root devDependencies so every workspace package resolves drizzle-orm with the same peer set. Without them, pnpm creates a second drizzle-orm copy and tables from one layer stop type-checking against another.
- **`createAuth()` is typed for PGlite.** Callers pass `FrameworkDatabase` through a cast (`server/utils/auth.ts`, `packages/cli/src/auth.ts`); BetterAuth's adapter only uses the shared pg-core API.
- **`manage` discovers custom commands only for unknown names and `--help`** (it has to evaluate the Nuxt config). Built-in commands start without that cost.
- **`inspectdb` writes to `<layer>/.inspectdb/`**, a dot-folder that TypeScript globs and Nuxt skip, because drizzle-kit sometimes emits code that doesn't compile.
- **`assertAdminPermission` relies on the session the admin guard put in `event.context`** and on `useEvent()` (Nitro `experimental.asyncContext`, enabled in core). Pass the event explicitly outside `/api/_admin`.
- **Localhost cookies ignore the port.** Two Knit dev servers on `localhost:3000` and `localhost:3001` overwrite each other's session cookie in the same browser. Use `http://<name>.localhost:<port>` (or `127.0.0.1`) to keep them apart.
- **Drizzle renders columns unqualified inside `` sql`…` `` templates.** In correlated subqueries, write the table-qualified names literally.
- **Admin pages for one record live in `pages/admin/[model]/[id]/`** (`index.vue` is the change form, `history.vue` the history). A `[id].vue` next to an `[id]/` folder would turn the change form into a parent route.
- **Admin writes must log.** New write endpoints call `adminLog(event, [...])` (server/utils/admin.ts) so history stays complete.
- **List filters are whitelisted.** `buildAdminWhere` only honours `f.<field>` params for `listFilter` fields and the `dateHierarchy` field. Export, the list and the date bar share it, so they always agree.
- **Testing in the shared browser:** auth cookies are per host, not per port, so two dev servers on `localhost` log each other out. Use a distinct host such as `http://<name>.localhost:<port>`.
- **Task files run outside Nitro too.** `manage worker` / `runtask` import `server/tasks/*.ts` with tsx, where there are no auto-imports. Inside them, import `defineTask` from `@framework/core/tasks` (Nitro auto-imports its own `defineTask`, which is a different thing), use `ctx.db` instead of `useDB()`, and import tables from the schema file.
- **CSRF guard:** cookie-carrying cross-site `POST`/`PUT`/`PATCH`/`DELETE` to `/api/**` get 403. When testing with curl, either send no `Origin` header or send the server's own origin. Webhooks need `NUXT_KNIT_SECURITY_CSRF_EXEMPT`.
- **CSP:** inline scripts need the per-request nonce. Anything Nuxt/unhead renders is stamped automatically. For hand-written inline `<script>` in server output, use `useCspNonce(event)`. Third-party origins go in `NUXT_KNIT_SECURITY_CSP_EXTRA`.
- **Platform server plugins:** `00.knit-tasks.ts` is named so that its `close` hook (which stops the in-server worker) runs before `database.ts` closes PGlite.
- **Route middleware redirect loops hang SSR** instead of erroring, because Nuxt follows middleware redirects internally on the server. Any public `/admin/*` page must be exempted in *both* `admin-setup.global.ts` and `admin.global.ts`.

## Verifying a change

1. `pnpm typecheck` and `pnpm test` pass. New behaviour gets a test:
   - Framework internals: `packages/core/test/unit/*.test.ts` (use the real schemas from `test/unit/fixtures.ts`).
   - HTTP behaviour: `packages/core/test/e2e/*.test.ts` (`createTestClient`).
   - App features: `layers/<app>/test/*.test.ts`.
   Prove a regression test can fail (break the code, watch it go red) before trusting it.
2. Schema change: run `pnpm manage makemigrations` (it should print "No schema changes" afterwards) and `pnpm manage migrate`.
3. Admin or API change: `pnpm dev`, sign in at `/admin/login` with a superuser, and exercise list, create (including a validation error), edit and delete, in both light and dark mode. The admin sidebar hides below the `lg` breakpoint (1024px).
4. Security-sensitive change: confirm that `/api/_admin` returns 401 when signed out and 403 for a non-admin, and that a staff user in a group only sees (and can only write) what the group grants.
5. Auth emails: with the console mailer the verification/reset links print in the `pnpm dev` terminal.
4. Security-sensitive change: confirm that `/api/_admin` returns 401 when signed out and 403 for a non-admin.
5. Rendering change: check that the page has no CSP violations in the browser console, in both dev and `node apps/web/.output/server/index.mjs`.
