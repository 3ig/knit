# AGENTS.md: working on Knit itself

This file is for agents changing the framework (`packages/core`, `packages/cli`). Building an app *with* Knit? The root [`AGENTS.md`](../../AGENTS.md) is the one to read. Everything there applies here too.

## Rules for framework work

1. **Verify before you claim.** `pnpm typecheck` and `pnpm test` after every change; for UI, run `pnpm dev` and look at it.
2. **Update the guide in `docs/` in the same change**, and the CHANGELOG's Unreleased section.
3. **Use the MCP servers** (`nuxt`, `nuxt-ui`, `better-auth`) for library APIs instead of guessing.
4. **Install with `pnpm add <pkg>@latest`.** Don't hand-edit versions. TypeScript stays on 6.x (vue-tsc/Volar don't support TypeScript 7 yet).
5. Strict TypeScript, no `any`, no `// TODO` stubs. Ship complete, working code.
6. **One name: `knit`.** Aliases are `#knit/*`, global types `Knit.*`, settings live under `runtimeConfig.knit` (`NUXT_KNIT_*`), internal routes under `/api/_knit/*`, the settings key in package.json is `"knit"`. Don't reintroduce `framework` in a name users type.
7. **Describe Knit on its own terms.** No explaining by analogy to other frameworks in code comments, help text, generated files or guides. The one exception is `docs/coming-from-django.md`; `packages/cli/test/unit/positioning.test.ts` fails on a mention anywhere else.
8. **Core is shipped as TypeScript source**, and Nuxt type-checks it inside every project. It must compile under the strictest settings a project may use: `apps/web` turns on `exactOptionalPropertyTypes`, `noPropertyAccessFromIndexSignature`, `noUncheckedIndexedAccess` and `noImplicitOverride`, so `pnpm typecheck` catches it. Don't pass `undefined` to optional properties (spread them in conditionally), use `obj['key']` for index signatures, and narrow indexed access instead of asserting. `node scripts/verify-packages.mjs` checks the same in a project generated from packed tarballs (CI runs it).
9. **Keep `pnpm install && pnpm dev`, then /admin** the whole first-run path. If you change setup, check it on a clean copy: rsync the repo without `node_modules`, `.nuxt` and `.data` into a scratch directory, `pnpm install && pnpm dev`; also `pnpm build` and `node apps/web/.output/server/index.mjs` with `NUXT_BETTER_AUTH_SECRET` set.

## Map

| Path | What it is |
| --- | --- |
| **Kernel** | |
| `packages/core/nuxt.config.ts` | Core layer config: modules, `runtimeConfig` (`knit.*`, `betterAuth`, `mail`), aliases |
| `packages/core/kernel/schema-module.ts` | Discovers layer schemas and `admin.ts`, adds each layer's `app/admin/` as a global components dir (prefix `Admin`, resolved by name through `<AdminExtension>`), generates `#knit/schema` / `#knit/admin`, declares the global `Framework.*` types |
| `packages/core/kernel/platform.ts` + `platform-module.ts` | Discovers `server/tasks/*.ts`, `server/sitemaps/*.ts` and `server/channels/*.ts`, generates `#knit/tasks` / `#knit/sitemaps` / `#knit/channels`, registers the `knit:scheduler` Nitro task |
| `packages/core/kernel/discover.ts`, `kernel/settings.ts` | Pure discovery + barrel rendering (schema, admin, `#knit/apps` app labels), and the `knit` settings from package.json (both shared with the CLI) |
| `packages/core/kernel/schema-check.ts` | `checkLayerSchemas`: clashing exports/tables and app prefixes, run by the schema barrel and the CLI; registers the app labels |
| `packages/core/server/utils/paths.ts` | `useAppRoot()` / `resolveAppPath()`: relative runtime paths resolve against the app folder (dev) or the folder holding `.output` |
| `packages/core/kernel/rendering.ts` + `rendering-module.ts` | `knit: { spa: true }` layers → `ssr: false` route rules; enables `defineRouteRules` (inline route rules) |
| **Data** | |
| `packages/core/server/database/schema.ts` | Core tables: `auth_*` (BetterAuth + admin plugin), groups/permissions, `admin_log_entry`; re-exports `knit_task` |
| `packages/core/server/lib/db.ts` | `createDatabase()` (PGlite, or node-postgres with `DATABASE_URL`), `KnitDatabase`, `closeDatabase()`, the PGlite-only process lock |
| `packages/core/server/lib/models/` | `@knit-framework/core/models`: `useModel`, `defineModelMeta`, `signals`, write validation, `ValidationError` / `DoesNotExistError` |
| `packages/core/server/lib/storage/column.ts` | `@knit-framework/core/fields`: `fileColumn()` (marked so the admin infers the file widget) |
| `packages/core/server/lib/migrations.ts` | `migrationStatus` / `applyMigrations` / `readMigrationSql` on both backends |
| `packages/core/server/lib/setup.ts`, `server/utils/ready.ts`, `server/middleware/00.knit-ready.ts` | First-run state, and startup work (dev auto-migrate) every request waits for |
| **Auth** | |
| `packages/core/server/lib/auth.ts` | `createAuth()`: BetterAuth + drizzle adapter + `admin()` + `customSession` (`access`), reset/verification emails, rate limiting, social providers, `genericOAuth` (`oidc`), `twoFactor`, `passkey`, `organization` (always registered, so session types never depend on settings) |
| `packages/core/server/lib/organizations.ts`, `shared/organizations.ts`, `app/composables/useOrganization.ts`, `app/pages/accounts/{organizations,invitations}/**` | Organizations (`NUXT_KNIT_AUTH_ORGANIZATIONS_ENABLED`): `resolveActorOrganization` (session's active organization + membership → `ModelActor.organization`, resolved with the session in `getAuthSession`, `requestOrganization(event)`), policy helpers `inActiveOrganization` / `hasOrganizationRole` / `assignOrganization` in `server/lib/models/policy.ts`, the pages and the account-menu switcher. Guide: `docs/organizations.md` |
| `packages/core/server/lib/api-tokens.ts`, `server/utils/api-tokens.ts`, `server/api/_knit/tokens/**`, `app/components/accounts/ApiTokens.vue` | API tokens (`NUXT_KNIT_AUTH_API_TOKENS_ENABLED`): create, hash, resolve, revoke; the bearer branch of `getAuthSession` is in `server/utils/auth.ts` |
| `packages/core/server/lib/rate-limit/`, `server/utils/rate-limit.ts`, `server/plugins/knit-rate-limit.ts` | Rate limiting: memory and database stores, `checkRateLimit`, `assertRateLimit`, `limitRequest` (called by the resource, endpoint and upload handlers) |
| `packages/core/server/lib/models/keyset.ts` | Cursor (keyset) pagination behind `paginateCursor()` and a resource's `?cursor=` |
| `packages/core/shared/sign-in.ts`, `server/lib/sign-in.ts`, `server/api/_knit/auth/options.get.ts` | Sign-in options: provider catalog, `GET /api/_knit/auth/options`, which `/api/auth/*` routes a turned-off feature refuses (in `server/api/auth/[...all].ts`, 404 `KNIT_E1909`), provider avatar hosts for the CSP. `requireAdminAccess` refuses unenrolled staff with `NUXT_KNIT_AUTH_TWO_FACTOR=staff` (403 `KNIT_E1908`) |
| `packages/core/server/lib/permissions/`, `shared/auth.ts` | Groups & permissions (`syncPermissions`, `resolveAccess`, `userHasPerm(s)`, `set*`); pure rules (`#knit/auth-types`) |
| `packages/core/server/utils/{auth,permissions}.ts` | `requireAuth` / `requireStaff` / `requireSuperuser` / `requirePermission`, `hasPerm(s)`, `effectiveAdminPermissions`, `getAdminModelAccess` |
| `packages/core/server/plugins/auth.ts` | Boot: configures mail, syncs permissions for registered models |
| `packages/core/server/api/_knit/auth/`, `app/pages/admin/auth/**` | Group/user permission assignment |
| `packages/core/server/lib/logger/`, `server/utils/logger.ts`, `server/plugins/0.logger.ts` | LogLayer setup (pretty/JSON, redaction), `useLogger` / `useRequestLogger`, per-request context and request lines (the plugin is named `0.` so it loads before `00.*`) |
| `packages/core/server/lib/mail/` | `sendMail`, `defineMailTemplate`, mailers `console` / `smtp` / `memory` / `custom`; auth email templates |
| **Admin** | |
| `packages/core/server/lib/admin/` | `registry.ts` (options, `tabularInline`, `manyToMany`, actions, `registerAdminPage`, `registerDashboardCard`), `checks.ts` (option checks, missing `app/admin/` components), `introspect.ts` (table → metadata), `filters.ts`, `related.ts` (inline/M2M saves), `log.ts` (history), `validation.ts` |
| `packages/core/server/api/_admin/` | Admin REST endpoints. Writes go through `useModel` and log via `adminLog()`; `index`/`_meta` return per-user `access` |
| `packages/core/server/middleware/admin-guard.ts` | `/api/_admin/*`: admin access plus the model permission for the HTTP method |
| `packages/core/shared/admin.ts` | Metadata types shared by server and UI (`#knit/admin-types`) |
| `packages/core/admin.ts` | Core registrations: users (set password, ban, sign out everywhere, impersonate), groups, log entries, tasks |
| `packages/core/app/` | `layouts/admin.vue`, `pages/admin/**` (incl. `setup.vue`, `[model]/[id]/{index,history}.vue`), `components/admin/*`, `pages/accounts/**`, `composables/{useAuth,useAdmin,useFlash}.ts`, `middleware/admin-setup.global.ts` (runs first) + `admin.global.ts` + named `auth`/`guest` |
| **Resources** | |
| `packages/core/kernel/resources.ts` + `resources-module.ts` | Discovers `server/resources/*.ts`, generates `#knit/resources`, mounts the handler under `knitResources.prefix` (default `/api/r`), sets `#knit/resources-types` and `runtimeConfig.public.knitResources` |
| `packages/core/server/lib/resources/` | `@knit-framework/core/resources`: `defineResource`, permission rules (`checkRule`, `isOwner`, `allOf`), `resourceInfo` (reuses admin introspection), operations (`listResource`, `createResource`, …, `resourceSchema`, `resourceChoices`), `buildOpenApiDocument`, docs page |
| `packages/core/server/handlers/resources.ts`, `server/utils/resources.ts` | The one Nitro handler routing `<prefix>/**`; registry loading and `createResourceContext()` |
| `packages/core/shared/resources.ts` | Contract (`ResourceSchema`, `ResourcePage`), form value helpers, `resourceParseError`, component label defaults |
| `packages/core/app/{composables/useResource.ts,components/KnitModelForm.vue,components/KnitFieldInput.vue}` | Typed client, ModelForm, generic field input (all admin widgets; relation options from a `choicesUrl`) |
| `docs/resources.md` | Guide: options, permission table, endpoints, OpenAPI, `useResource`, `<KnitModelForm>` |
| `packages/core/server/lib/endpoints/`, `kernel/endpoints.ts`, `server/plugins/knit-endpoints.ts`, `server/utils/endpoints.ts` | `@knit-framework/core/endpoints`: `defineEndpoint` (returns a Nitro handler carrying its options), `runEndpoint` (permission → params → query → body → handler → response; pure), OpenAPI operations merged by `buildOpenApiDocument({ endpoints })`. `kernel/endpoints.ts` finds `server/{api,routes}/**` files that mention `defineEndpoint(` and renders `#knit/endpoints` (wired in `resources-module.ts`; the resources handler registers it for `openapi.json`). The plugin installs the request runner. Guide: `docs/endpoints.md` |
| **Platform** | |
| `packages/core/server/lib/security/`, `server/middleware/00.security.ts`, `server/plugins/knit-security.ts`, `app/plugins/knit-csp.server.ts` | Security headers, CSRF guard for `/api/**`, nonce CSP |
| `packages/core/server/lib/tasks/` | `defineTask`, `enqueue`, `knit_task` queue, worker, cron; wired by `server/plugins/00.knit-tasks.ts` |
| `packages/core/server/lib/realtime/`, `server/api/_realtime/{sse.get,ws}.ts`, `server/utils/realtime.ts`, `server/plugins/knit-realtime.ts`, `app/composables/useRealtime.ts`, `shared/realtime.ts` | `@knit-framework/core/realtime`: `defineChannel` (discovered from `server/channels/*.ts` into `#knit/channels`), the broker (`publish`; memory or Postgres LISTEN/NOTIFY), `broadcastModel`, the SSE/WebSocket endpoints, `useRealtime` / `useRealtimeModel`. Guide: `docs/realtime.md` |
| `packages/core/server/lib/{cache,storage,sitemap,feeds}/` | Cache, file storage (fs/S3), sitemap/feed rendering; Nitro wrappers in `server/utils/*` |
| `packages/core/shared/{files,flash}.ts`, `shared/utils/humanize.ts`, `app/components/KnitFileInput.vue` | File/flash contracts, humanize filters (auto-imported both sides), file input |
| `packages/core/i18n/` (`locales/{en,de,es}.json`, `layer-locales.ts`, `i18n.config.ts`), `app/plugins/knit-i18n.ts`, `app/composables/{useAdminI18n,useKnitLocale}.ts`, `app/components/KnitLocaleSelect.vue` | UI translations (`@nuxtjs/i18n`, `no_prefix`, `knit_locale` cookie); per-layer locale discovery; `<html lang dir>` (Nuxt UI's locale follows i18n by itself); model-label lookups; language switcher. Guide: `docs/i18n.md` |
| **Testing** | |
| `packages/core/testing/` | `@knit-framework/core/testing`: `createTestDatabase`, `defineFactory`, `createTestClient` |
| `vitest.config.ts`, `tsconfig.test.json`, `packages/*/test/` | Test projects (`unit`, `e2e`) and the typecheck config for test code |
| **CLI & apps** | |
| `packages/cli/src/` | `project.ts` (Nuxt config, layers, `.env`), `database.ts`, `drizzle.ts`, `fixtures.ts`, `auth.ts`, `custom-commands.ts`, `platform.ts`, `deploy-checks.ts`, `builtins.ts` (command list), `commands/*`. Every command that agents run supports `--json` (one JSON document on stdout, humans on stderr) |
| `packages/cli/src/templates/{layer,files,generate,model}.ts`, `commands/{startapp,generate}.ts` | What `startapp` writes (full app, or `--minimal`) and the single-file generators behind `generate <resource\|task\|channel\|command\|test\|page>`. Generated files must typecheck and lint in a real project: `scripts/verify-packages.mjs` runs both in generated projects |
| `packages/cli/src/commands/{routes,openapi}.ts` | `manage routes` (pages, API routes, resource endpoints) and `manage openapi` (the resources' OpenAPI document, no server needed) |
| `packages/cli/src/describe.ts`, `commands/{describe,mcp}.ts` | `manage describe [--json]` (the project as one JSON document) and `manage mcp` (stdio MCP server: tools run `manage … --json` in child processes and return structured content; resources `knit://describe`, `knit://docs/{topic}`, `knit://agents`; write tools only with `--allow-writes`; describe is cached by file fingerprint). Keep the JSON stable: bump `DESCRIBE_FORMAT` on breaking changes |
| `packages/cli/src/dev-bridge.ts`, `migration-files.ts`, `shared/dev-bridge.ts`, `server/handlers/dev-migrations.ts` | Dev bridge (migration commands through the running `pnpm dev`, token in `<dataDir>.dev.json`, dev-only route) and migration-folder edits (`removemigration`) |
| `packages/core/kernel/devtools-module.ts` + `devtools.ts`, `app/devtools/page.vue`, `server/handlers/dev-tools{,-cookie}.ts`, `server/lib/dev/{overview,row-counts}.ts`, `shared/devtools.ts` | The Knit tab in Nuxt DevTools, dev only: dock entry (`onDevtoolsReady`), the page at `/__knit/devtools` (mounted with `extendPages`), `#knit/dev-routes` (pages + route files + module handlers, captured at build time), `GET /api/_knit/dev/overview`, `POST …/run-task`, `POST …/migrate` (the dev bridge token header, or the page's httpOnly cookie + `Sec-Fetch-Site: same-origin` + a local or `NUXT_KNIT_DEV_ALLOWED_HOSTS` host). The cookie holds its own token (`knit.devToolsToken`), never the bridge token, and is set only for a load from this machine: the dev server stamps each request with its socket address (`DEV_PEER_HEADER`), since the worker sees none. Row counts are Postgres' estimates for large tables. Guide: `docs/devtools.md` |
| `packages/create-knit/` | `pnpm create knit`: `index.mjs` (no dependencies) writes a project from `template/`, which `build-template.mjs` assembles from this repo at pack time (rewriting monorepo paths). Files that only exist in generated projects (CI workflow, `eslint.config.mjs`, `renovate.json`, `tsconfig.test.json`, the e2e smoke test) live in `static/`. Test with packed tarballs: `KNIT_CREATE_TARBALLS=<dir>` (see CONTRIBUTING.md) |
| `apps/site/`, `scripts/doc-links.mjs`, `.github/workflows/site.yml` | The website (Nuxt + Nuxt UI + Nuxt Content, static, served from GitHub Pages under `/knit/`). It renders `docs/*.md` and `CHANGELOG.md` directly; `doc-links.mjs` holds the link-rewriting rules shared with `copy-docs.mjs`. `pnpm site:dev`, `pnpm site:build`; `apps/site/scripts/check-links.mjs` fails on broken links. Sidebar order: `apps/site/shared/utils/docs-nav.ts` |
| `packages/cli/test/unit/positioning.test.ts` | Fails when a file other than `docs/coming-from-django.md` explains Knit by analogy to Django |
| `scripts/set-version.mjs`, `scripts/copy-docs.mjs`, `.github/workflows/release.yml` | One version for all packages; guides copied into `@knit-framework/core` at pack time; tag-triggered npm publish |
| `layers/example-blog/` | Reference app: schema with meta/signals/`fileColumn`, `admin.ts` showing every option, seed, custom command, tasks, sitemap, feeds, `server/resources/{posts,comments}.ts`, `/blog` pages with comments (`KnitModelForm`), a test |
| `apps/web/` | The consuming project; extends core and the layers |
| `docker-compose.yml`, `docker/` | Dev services (Postgres, Mailpit, optional app container); production `Dockerfile` (runtime + `tools` targets), `docker-compose.prod.yml`, `.env.production.example`. Each Dockerfile has its own `<name>.dockerignore` |

## Commands

```bash
pnpm install
pnpm dev                                  # apps/web dev server
pnpm typecheck                            # core + cli + web + test code; must pass
pnpm test                                 # unit (~3 s) + e2e (~10 s, builds apps/web); must pass
pnpm manage test --unit                   # fast loop while iterating
pnpm --filter @knit-framework/core typecheck   # core alone (as a standalone layer)
pnpm manage makemigrations --name <slug>  # after any schema change
pnpm manage migrate
pnpm manage startapp <name>              # a full app; --minimal for schema + admin + command only
pnpm manage generate task <app> <name>   # also resource | channel | command | test | page
pnpm manage routes                       # pages, API routes, resource endpoints
pnpm -s manage openapi -o openapi.json
pnpm manage showmigrations
pnpm manage shell                         # REPL: db, tables, operators, useModel, signals; top-level await
pnpm manage dbshell -c 'select 1'         # SQL shell (or interactive)
pnpm manage seed                          # each layer's server/database/seed.ts
pnpm -s manage dumpdata example-blog > f.json && pnpm manage loaddata f.json
pnpm manage flush --no-input
DATABASE_URL=postgres://… pnpm manage migrate   # Postgres instead of PGlite
pnpm check                                # health check; start here when something is off
pnpm manage check --deploy                # production settings checks
pnpm manage runtask [name] [--payload '{…}'] [--enqueue]
pnpm manage worker [--burst]              # database task queue + cron (server must be stopped: PGlite)
pnpm manage clearcache
KNIT_SUPERUSER_PASSWORD=… pnpm manage createsuperuser --no-input --email a@b.c
pnpm manage changepassword a@b.c
pnpm manage sendtestemail a@b.c         # console mailer unless NUXT_MAIL_URL is set
```

The first-run path for a fresh clone must stay **`pnpm install && pnpm dev`, then open /admin**. If you change setup, check it on a clean copy: rsync the repo without `node_modules`, `.nuxt` and `.data` into a scratch directory, then run `pnpm install && pnpm dev`. Also run `pnpm build` and start `node apps/web/.output/server/index.mjs` with `NUXT_BETTER_AUTH_SECRET` set.

## Conventions

- **A new app** is always `pnpm manage startapp <name>`. It writes `package.json` (with `@knit-framework/core` and the same `drizzle-orm` range as core), `nuxt.config.ts` (with `$meta.name` and `knit.app`), `tsconfig.json`, `server/database/schema.ts`, `admin.ts`, a resource, a page, a seed, a command, a test, `i18n/locales/en.json` and a README, then adds the layer to `apps/web` `extends`. More files in an existing app come from `pnpm manage generate`.
- **Tables** are named `<app>_<model>` with explicit snake_case column names. Each table needs exactly one single-column primary key for the admin to work.
- **Cross-app references** import the table directly, e.g. `import { user } from '@knit-framework/core/schema'`.
- **Relations** are defined with `relations()` next to the tables, so that `useDB().query.x.findMany({ with })` works.
- **Writes go through `useModel(table)`** (validation, `clean()`, signals, transaction). Raw `useDB()` is for reads and bulk/maintenance work. Declare `defineModelMeta(...)` and signal receivers at the bottom of the layer's `server/database/schema.ts`, which both Nitro and `manage` load.
- **Custom management commands** go in `<layer>/commands/<name>.ts` with a default `defineManageCommand(...)`; seeds in `<layer>/server/database/seed.ts` with `defineSeed(...)`. Both import from `@knit-framework/core/commands` / `@knit-framework/core/models`, not from Nitro auto-imports.
- **Server code** uses auto-imports (`useDB`, `tables`, `requireAdmin`, …). Framework-agnostic code goes in `server/lib/` (importable by the CLI). Nitro-only helpers go in `server/utils/`.
- **Admin UI** uses Nuxt UI components only (check them via the `nuxt-ui` MCP) and semantic color tokens (`text-muted`, `bg-elevated`, `border-default`…). Never hardcode colors, so light and dark both work.
- **Permissions** are `<app>.<action>_<model>`. The app label is `knit: { app }` in the layer's nuxt.config (default: layer name in snake_case; core is `auth`, `admin`, `knit`), every table must be named `<label>_<model>`, and `checkLayerSchemas` (`kernel/schema-check.ts`) fails startup and `manage` on clashing exports/tables or a missing prefix. Superuser = role `admin`, staff = role `staff`. Check on the server with `requirePermission(event, perm)` / `hasPerm(session, perm)`, and in the UI with `useAuth().can(perm)` (display only). Extra per-model permissions go in `registerAdminModel(table, { customPermissions })`; they are created at startup, no migration needed.
- **Logging** goes through LogLayer: `useLogger('scope')` / `useRequestLogger(event)` in Nitro code, `getLogger('scope')` from `@knit-framework/core/logger` in shared code (tasks, CLI, `server/lib`). Never `console.*` in framework code; the console mailer is the only exception (printing the email is its job).
- **Email** goes through `sendMail()` / `defineMailTemplate()` from `@knit-framework/core/mail`; never instantiate nodemailer directly.
- **All UI strings go through `t()` / `$t()`** (`useI18n()`), under `knit.*` in `packages/core/i18n/locales/*.json`. Add every new key to **all** core locales (`en`, `de`, `es`) with a real translation; `test/unit/i18n.test.ts` fails on missing/extra keys. Pass sentence parts as placeholders instead of concatenating or calling `toLowerCase()`; model messages get `{model}`/`{modelLower}`/`{models}`/`{modelsLower}` from `useAdminI18n().modelParams()`. Plurals: `t(key, { count: n(count) }, count)` with `"one | other"` messages. Model metadata from the API is English: run it through `useAdminI18n().localizeMeta()` / `useAdminIndex()` (which already does) before display.
- **Admin client helpers** are prefixed `admin*` (in `app/utils/admin-form.ts`) or live in `useAdmin*` composables, to avoid auto-import collisions with user apps.

## Gotchas (each one has bitten us)

- **Nitro tree-shaking:** Nitro treats modules as side-effect-free. `admin.ts` files exist only for their side effects, so the module adds them to `nitro.moduleSideEffects`. Any new side-effect-only import needs the same.
- **pnpm strict layout:** generated `.d.ts` files in `apps/web/.nuxt` can't resolve packages that `apps/web` doesn't depend on, and an unresolved type import silently becomes `any`. Reference types through core's own files instead (see `Knit.Database` in `schema-module.ts`).
- **drizzle-kit paths:** drizzle-kit wants paths relative to its working directory and won't create parent directories. `packages/cli/src/drizzle.ts` handles both.
- **Typed `$fetch`:** for `/api/_admin/${a}/${b}`, the route matcher can't tell `[id]` from `_meta`. Widen the URL to `string` for non-GET calls.
- **Layouts:** `apps/web/app/app.vue` must render `<UApp><NuxtLayout><NuxtPage /></NuxtLayout></UApp>`.
- **New layer files are picked up live.** The kernel modules watch for added/removed schema, `admin.ts`, resource, task and channel files (`builder:watch` in `kernel/*-module.ts`) and regenerate the barrels; Nitro reloads. Only new locale files need a `pnpm dev` restart (`i18n/layer-locales.ts` has no watcher).
- **Every layer runs `postinstall: nuxt prepare`.** A layer's `tsconfig.json` references its own `.nuxt/`, and Vite fails to transform the layer's files if that's missing. `startapp` adds the script and a `nuxt` devDependency.
- **Generated barrels must be valid JavaScript** (no `as const` and no type syntax). In `nuxt build` the build dir moves to `node_modules/.cache/nuxt/.nuxt`, which Nitro neither transpiles nor treats as having side effects. Whatever imports a generated barrel must also *use* its export at runtime, or production drops it (see `server/plugins/admin-registry.ts`).
- **Signal receivers and `clean()` must use the `db` they are given.** Model writes run in a transaction; on PGlite, querying the outer `useDB()` from inside it waits for the transaction to finish, which deadlocks.
- **Model errors are h3 errors by duck typing.** `ValidationError` / `DoesNotExistError` set a static `__h3_error__` flag so Nitro returns their status and `data.issues` in production. A plain `Error` subclass would be masked as a 500 "Server Error".
- **One drizzle-orm instance.** `pg` and `@types/pg` are root devDependencies so every workspace package resolves drizzle-orm with the same peer set. Without them, pnpm creates a second drizzle-orm copy and tables from one layer stop type-checking against another.
- **Database types:** library code takes `PgDatabase<PgQueryResultHKT, S>` (or `KnitDatabase<S>`), never `PgliteDatabase`, so it works on both backends. Close with `closeDatabase(db)`, not `db.$client.close()`.
- **`manage` discovers custom commands only for unknown names and `--help`** (it has to evaluate the Nuxt config). Built-in commands start without that cost.
- **`inspectdb` writes to `<layer>/.inspectdb/`**, a dot-folder that TypeScript globs and Nuxt skip, because drizzle-kit sometimes emits code that doesn't compile.
- **`assertAdminPermission` relies on the session the admin guard put in `event.context`** and on `useEvent()` (Nitro `experimental.asyncContext`, enabled in core). Pass the event explicitly outside `/api/_admin`.
- **Localhost cookies ignore the port.** Two Knit dev servers on `localhost:3000` and `localhost:3001` overwrite each other's session cookie in the same browser. Use `http://<name>.localhost:<port>` (or `127.0.0.1`) to keep them apart.
- **Drizzle renders columns unqualified inside `` sql`…` `` templates.** In correlated subqueries, write the table-qualified names literally.
- **Admin pages for one record live in `pages/admin/[model]/[id]/`** (`index.vue` is the change form, `history.vue` the history). A `[id].vue` next to an `[id]/` folder would turn the change form into a parent route.
- **Vue's global `useModel` shadows the server one** in typechecking (Vue's `v-model` helper). Server files that use the model service import it explicitly: `import { useModel } from '<core>/server/utils/models'`.
- **Admin writes must log.** New write endpoints call `adminLog(event, [...])` (server/utils/admin.ts) so history stays complete.
- **List filters are whitelisted.** `buildAdminWhere` only honours `f.<field>` params for `listFilter` fields and the `dateHierarchy` field. Export, the list and the date bar share it, so they always agree.
- **Task files run outside Nitro too.** `manage worker` / `runtask` import `server/tasks/*.ts` with tsx, where there are no auto-imports. Inside them, import `defineTask` from `@knit-framework/core/tasks` (Nitro auto-imports its own `defineTask`, which is a different thing), use `ctx.db` instead of `useDB()`, and import tables from the schema file.
- **Realtime channels are default-deny.** A channel without `authorize` needs a signed-in user, and a name that matches no exported `defineChannel()` is refused. `broadcastModel` publishes after commit through `onCommit()`, so it sees only `useModel` writes; wrapping model writes in a raw `db.transaction()` makes events fire before your outer commit (use `atomic()`). WebSocket handshakes skip server middleware: the handler checks `Origin` and reads the session itself. The `memory` backend doesn't cross processes, so a `manage worker` needs `NUXT_KNIT_REALTIME_BACKEND=postgres` to reach browsers.
- **CSRF guard:** cookie-carrying cross-site `POST`/`PUT`/`PATCH`/`DELETE` to `/api/**` get 403. When testing with curl, either send no `Origin` header or send the server's own origin. Webhooks need `NUXT_KNIT_SECURITY_CSRF_EXEMPT`.
- **CSP:** inline scripts need the per-request nonce. Anything Nuxt/unhead renders is stamped automatically. For hand-written inline `<script>` in server output, use `useCspNonce(event)`. Third-party origins go in `NUXT_KNIT_SECURITY_CSP_EXTRA`.
- **Platform server plugins:** `00.knit-tasks.ts` is named so that its `close` hook (which stops the in-server worker) runs before `database.ts` closes PGlite.
- **Endpoint discovery is a text search.** Only route files whose source contains `defineEndpoint(` are imported into `#knit/endpoints` and by `manage` (which provides `defineEndpoint` as a global while importing, for files that rely on the auto-import). Keep `server/utils/endpoints.ts` free of `#knit/endpoints`: route files import it, so it would form an import cycle.
- **Resources live in `<layer>/server/resources/*.ts` and must be exported** (default or named). The barrel collects exports, so a file that only calls `defineResource()` without exporting registers nothing. New files need a dev restart. They are Nitro-only (`manage` doesn't load them).
- **Resource writes are default-deny.** `create`/`update`/`delete` without a rule return 401/403; reads default to `'public'`. A resource with no `fields` exposes every non-`exclude`d column, so list fields explicitly for public APIs.
- **Read-only fields are stripped before hooks run.** `beforeCreate`/`beforeUpdate` get only the writable keys from the body; keys they add (e.g. `authorId`) are written even if read-only. Server-set values belong there, not in the request.
- **Resource `_choices` read through the target table's resource.** No resource for the target → no `choicesUrl` and a 404, by design (no leaking rows a visitor can't list). Add a read-only resource (like `posts`) to make a foreign key selectable.
- **Resource row-level rules run after the lookup.** A rule containing a function is evaluated with `ctx.row`, so out-of-scope rows give 404 before the rule runs; static rules give 401/403 first. The handler is one catch-all route, so typed `$fetch` can't infer its responses: pass the type (`$fetch<ResourcePage<T>>`).
- **Don't edit `KnitFieldInput`/`KnitModelForm` strings in place.** Their UI strings are the `KNIT_*_LABELS` defaults in `shared/resources.ts`, overridable with the `labels` props (for i18n).
- **Relative times in SSR pages hydrate differently.** Use `<NuxtTime relative>` instead of `naturaltime()` in templates rendered on the server.
- **vue-i18n parses `{…}` in messages as placeholders.** A literal brace in any locale string breaks that whole language at runtime; the i18n unit test compiles every core and layer locale file to catch it.
- **Route middleware redirect loops hang SSR** instead of erroring, because Nuxt follows middleware redirects internally on the server. Any public `/admin/*` page must be exempted in *both* `admin-setup.global.ts` and `admin.global.ts`.

- **vue-i18n message syntax:** `@`, `|`, `{`, `}` are special in locale JSON. A literal `@` is `{'@'}` (e.g. email placeholders); a stray `|` silently turns a message into plural forms.
- **`@nuxtjs/i18n` rewrites `defineI18n…(…)` calls in `i18n/i18n.config.ts` with a greedy regex**, comments included. Mentioning the helper in a comment there breaks the build ("Expected `)`"). Core's config is a plain function for that reason (and because the Node tsconfig has no auto-imports).
- **A layer's `i18n/locales/*.json` is merged only through core's `i18n/layer-locales.ts`**, which must stay before `@nuxtjs/i18n` in core's `modules`. A layer that sets its own `i18n` key in `nuxt.config.ts` must list its locale files itself. New locale files need a dev-server restart.
- **Composables lose the Nuxt context after an `await` on the server** (only `<script setup>` restores it). Call `useAdminI18n()` / `useNuxtApp()` before the first `await` in a composable, as `useAdminIndex()` does; otherwise SSR fails with NUXT_E1001.
- **Nuxt UI follows `@nuxtjs/i18n` by itself** (its `ui-i18n` plugin lazy-loads the matching Nuxt UI locale). Don't provide the locale yourself (Vue warns "App already provides…" on every render) and don't pass `:locale` to `UApp`, which would freeze Nuxt UI's strings in one language.

- **Error hints** live in `server/lib/logger/hints.ts` (logged by `plugins/0.logger.ts` and the `manage` error wrapper). When a newcomer-facing error is cryptic, add a pattern there instead of documenting the workaround.
- **Admin option checks** (`server/lib/admin/checks.ts`) run in `registerAdminModel()` (warning) and `manage check` (error). A new admin option that names fields must be added to its lists.

- **Guides live in `docs/` at the repository root.** `packages/core/docs/` is a git-ignored copy made for publishing (`scripts/copy-docs.mjs`): an edit there is lost, and its `reference.json` is stale.
- **Every export is public unless tagged.** A new export of an import path shows up in the API reference and counts as public API. Tag plumbing `@internal` (it leaves the reference), and a young API `@experimental` (it stays, marked). `pnpm docs:reference` prints the public count; a jump in it needs a reason.
- **Session reads may be cached** (`knit.auth.sessionCache`, the BetterAuth cookie cache plus the access cache in `createAuth`). `getAuthSession` asks the database for writes and for `/api/_admin` and `/api/_knit`; `server/plugins/knit-session-cache.ts` drops the cache cookie after every write, because BetterAuth renews it on some routes with the session as it was before the write (`organization/create`). A new place that must not see a stale session passes `query: { disableCookieCache: true }`.
- **A token request has no cookie session.** `getAuthSession` builds the session from `knit_api_token` when the request carries `Authorization: Bearer knit_…`; `event.context.authToken` is set, there is no active organization, and `apiTokenRefusedOn()` lists the paths that answer 401. A new route family that must stay browser-only goes on that list.
- **Rate-limit keys:** the default limits use one bucket per caller and kind (`writes`, `uploads`, `reads`); a route with its own `rateLimit` gets a bucket named after it (`resource:<slug>:write`, `endpoint:<method> <path>`). The limiter fails open, so a test that expects a 429 must have the `knit_rate_limit` table or use the `memory` store.
- **`sendMail()` throws, `queueMail()` does not.** Core's own request paths (auth callbacks) use `.queue()`; a queued payload is sealed with the auth secret and emptied after the send, so "retry" in the admin cannot resend it.
- **Cursor mode never counts.** `keysetPage()` (`server/lib/models/keyset.ts`) needs every order term to be a column; values travel as text and are cast back to the column type, so add a type to `CAST_TYPES` when a new column type must be sortable.
- **Migrations are applied by their own timestamp**, not "newer than the last applied" as drizzle's migrator does (`server/lib/migrations.ts`), so a migration merged late still runs.
- **Run the suite on Postgres before a release** when the change touches SQL: `KNIT_TEST_DATABASE_URL=postgres://… pnpm test` (CI does, in the `postgres` job). A test must not depend on which of several concurrent requests wins.

## Verifying a change

1. `pnpm typecheck`, `pnpm lint` and `pnpm test` pass. New behaviour gets a test:
   - Framework internals: `packages/core/test/unit/*.test.ts` (use the real schemas from `test/unit/fixtures.ts`).
   - HTTP behaviour: `packages/core/test/e2e/*.test.ts` (`createTestClient`).
   - App features: `layers/<app>/test/*.test.ts`.
   Prove a regression test can fail (break the code, watch it go red) before trusting it.
2. Schema change: run `pnpm manage makemigrations` (it should print "No schema changes" afterwards) and `pnpm manage migrate`.
3. Admin or API change: `pnpm dev`, sign in at `/admin/login` with a superuser, and exercise list, create (including a validation error), edit and delete, in both light and dark mode. The admin sidebar hides below the `lg` breakpoint (1024px).
4. Security-sensitive change: `/api/_admin` returns 401 when signed out and 403 for a non-admin; a staff user in a group only sees (and can only write) what the group grants. The e2e suite covers these.
5. Auth emails: with the console mailer, verification/reset links print in the `pnpm dev` terminal.
6. Rendering change: no CSP violations in the browser console, in both dev and `node apps/web/.output/server/index.mjs`.
