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
| `packages/core/server/lib/db.ts` | `createDatabase()` (PGlite + Drizzle) and the cross-process lock |
| `packages/core/server/lib/auth.ts` | `createAuth()` (BetterAuth + drizzle adapter + `admin()` plugin) and `hasRole` |
| `packages/core/server/lib/admin/` | `registry.ts` (registerAdminModel), `introspect.ts` (table → field metadata), `validation.ts` (drizzle-zod) |
| `packages/core/server/lib/migrations.ts` | `migrationStatus` / `applyMigrations` (same bookkeeping table as drizzle-kit), shared with the CLI |
| `packages/core/server/lib/setup.ts` + `server/api/_framework/setup.*` | First-run state (`ready` / `needs-admin` / `needs-migrations` / `disabled`) and first-admin creation |
| `packages/core/server/utils/ready.ts` + `server/middleware/00.framework-ready.ts` | Startup work (dev auto-migrate) that every request waits for; `frameworkToggle('dev'|'always'|'never')` |
| `packages/core/kernel/settings.ts` | Reads `framework` settings from package.json; one source of paths for the module and the CLI |
| `packages/core/server/utils/` | Auto-imported server helpers: `useDB`, `closeDB`, `useServerAuth`, `getAuthSession`, `requireAuth`, `requireAdmin`, `resolveAdminModel`, … |
| `packages/core/server/api/_admin/` | Generic admin REST endpoints |
| `packages/core/server/middleware/admin-guard.ts` | Requires the `admin` role for `/api/_admin/*` |
| `packages/core/shared/admin.ts` | Metadata types shared by server and UI (`#framework/admin-types`) |
| `packages/core/app/` | Admin UI: `layouts/admin.vue`, `pages/admin/**` (incl. `setup.vue` wizard), `components/admin/*`, `composables/useAuth.ts`, `composables/useAdmin.ts`, `middleware/admin-setup.global.ts` (runs first) + `admin.global.ts` |
| `packages/core/admin.ts` | Core's own admin registrations (users) |
| `packages/cli/src/` | `manage` CLI (citty): `project.ts` (loads Nuxt config, layers and `<app>/.env`), `drizzle.ts` (generated drizzle-kit config), `database.ts` (opens the DB with the merged schema), `commands/*` (startapp, makemigrations, migrate, showmigrations, createsuperuser, shell, check) |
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
pnpm -r typecheck                         # core + cli + web; must pass
pnpm --filter @framework/core typecheck   # core alone (as a standalone layer)
pnpm manage makemigrations --name <slug>  # after any schema change
pnpm manage migrate
pnpm manage startapp <name>
pnpm manage showmigrations
pnpm manage shell                         # REPL: db, tables, operators; top-level await
pnpm check                                # health check; start here when something is off
pnpm manage check --deploy                # production settings checks
pnpm manage runtask [name] [--payload '{…}'] [--enqueue]
pnpm manage worker [--burst]              # database task queue + cron (server must be stopped: PGlite)
pnpm manage clearcache
FRAMEWORK_SUPERUSER_PASSWORD=… pnpm manage createsuperuser --noinput --email a@b.c
```

The first-run path for a fresh clone must stay **`pnpm install && pnpm dev`, then open /admin**. If you change setup, check it on a clean copy: rsync the repo without `node_modules`, `.nuxt` and `.data` into a scratch directory, then run `pnpm install && pnpm dev`. Also run `pnpm build` and start `node apps/web/.output/server/index.mjs` with `NUXT_BETTER_AUTH_SECRET` set.

## Conventions

- **A new app** is always `pnpm manage startapp <name>`. It writes `package.json` (with `@framework/core` and the same `drizzle-orm` range as core), `nuxt.config.ts` (with `$meta.name`), `server/database/schema.ts`, `admin.ts` and `tsconfig.json`, then adds the layer to `apps/web` `extends`.
- **Tables** are named `<app>_<model>` with explicit snake_case column names. Each table needs exactly one single-column primary key for the admin to work.
- **Cross-app references** import the table directly, e.g. `import { user } from '@framework/core/schema'`.
- **Relations** are defined with `relations()` next to the tables, so that `useDB().query.x.findMany({ with })` works.
- **Server code** uses auto-imports (`useDB`, `tables`, `requireAdmin`, …). Framework-agnostic code goes in `server/lib/` (importable by the CLI). Nitro-only helpers go in `server/utils/`.
- **Admin UI** uses Nuxt UI components only (check them via the `nuxt-ui` MCP) and semantic color tokens (`text-muted`, `bg-elevated`, `border-default`…). Never hardcode colors, so light and dark both work.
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
- **Task files run outside Nitro too.** `manage worker` / `runtask` import `server/tasks/*.ts` with tsx, where there are no auto-imports. Inside them, import `defineTask` from `@framework/core/tasks` (Nitro auto-imports its own `defineTask`, which is a different thing), use `ctx.db` instead of `useDB()`, and import tables from the schema file.
- **CSRF guard:** cookie-carrying cross-site `POST`/`PUT`/`PATCH`/`DELETE` to `/api/**` get 403. When testing with curl, either send no `Origin` header or send the server's own origin. Webhooks need `NUXT_KNIT_SECURITY_CSRF_EXEMPT`.
- **CSP:** inline scripts need the per-request nonce. Anything Nuxt/unhead renders is stamped automatically. For hand-written inline `<script>` in server output, use `useCspNonce(event)`. Third-party origins go in `NUXT_KNIT_SECURITY_CSP_EXTRA`.
- **Platform server plugins:** `00.knit-tasks.ts` is named so that its `close` hook (which stops the in-server worker) runs before `database.ts` closes PGlite.
- **Route middleware redirect loops hang SSR** instead of erroring, because Nuxt follows middleware redirects internally on the server. Any public `/admin/*` page must be exempted in *both* `admin-setup.global.ts` and `admin.global.ts`.

## Verifying a change

1. `pnpm -r typecheck` passes.
2. Schema change: run `pnpm manage makemigrations` (it should print "No schema changes" afterwards) and `pnpm manage migrate`.
3. Admin or API change: `pnpm dev`, sign in at `/admin/login` with a superuser, and exercise list, create (including a validation error), edit and delete, in both light and dark mode. The admin sidebar hides below the `lg` breakpoint (1024px).
4. Security-sensitive change: confirm that `/api/_admin` returns 401 when signed out and 403 for a non-admin.
5. Rendering change: check that the page has no CSP violations in the browser console, in both dev and `node apps/web/.output/server/index.mjs`.
