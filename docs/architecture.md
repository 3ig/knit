# How Knit works

What happens at build time and at runtime. For a file-by-file map, see [AGENTS.md](../AGENTS.md).

## Layers are apps

Every Django app is a Nuxt layer (`layers/<app>`), and your project (`apps/web`) lists them in `extends`, in `INSTALLED_APPS` order. A layer can contribute pages, components, API routes, server middleware and plugins (all plain Nuxt). It can also provide these Knit conventions, which the kernel discovers:

| File in a layer | Discovered by | Becomes |
| --- | --- | --- |
| `server/database/schema.ts` | `kernel/schema-module.ts` | Part of the merged schema: `#framework/schema`, `useDB()`, migrations |
| `admin.ts` | `kernel/schema-module.ts` | Imported at startup (Django's `admin.autodiscover()`) |
| `server/tasks/*.ts` | `kernel/platform-module.ts` | `#framework/tasks` (worker, `runtask`, cron) |
| `server/sitemaps/*.ts` | `kernel/platform-module.ts` | `#framework/sitemaps` → `/sitemap.xml` |
| `server/channels/*.ts` | `kernel/platform-module.ts` | `#framework/channels` → realtime channels ([Realtime](realtime.md)) |
| `knit: { spa: true }` in `nuxt.config.ts` | `kernel/rendering-module.ts` | `ssr: false` route rules for the layer's pages ([Rendering modes](rendering.md)) |
| `commands/*.ts` | the CLI | `pnpm manage <name>` |
| `server/database/seed.ts` | the CLI | `pnpm manage seed` |

## Build time

1. The kernel modules scan `nuxt.options._layers` and generate plain-JavaScript barrels in `.nuxt/framework/`, aliased as `#framework/schema`, `#framework/admin`, `#framework/tasks` and `#framework/sitemaps`.
2. A generated `.d.ts` declares the global `Framework.Schema` / `Framework.Database` types, so `useDB()` and `tables` are typed with every layer's tables.
3. `admin.ts` files exist only for their side effects, so the kernel marks them (and their barrel) as side-effectful for Nitro. Otherwise tree-shaking would drop them from production builds.

## Request lifecycle (server)

1. `server/middleware/00.framework-ready.ts` waits for startup work (dev auto-migrate).
2. `server/middleware/00.security.ts` sets the security headers and rejects cross-site cookie-authenticated writes (CSRF).
3. `server/middleware/admin-guard.ts` requires admin access, plus the model permission for the HTTP method, on `/api/_admin/**`.
4. Your route runs. Writes through `useModel` validate, call `clean()`, fire signals, and commit in one transaction.
5. `server/plugins/knit-security.ts` stamps the CSP nonce into the rendered HTML.

Page navigation runs the global route middleware in alphabetical order: `accounts.global.ts` (404s `/accounts/*` when account pages are disabled), then `admin-setup.global.ts` (first-run redirect to the setup wizard), then `admin.global.ts` (admin pages need admin access).

## Startup (Nitro plugins)

`database.ts` runs pending migrations in dev and closes the database cleanly on shutdown. `auth.ts` configures mail and creates the permissions for every registered model. `admin-registry.ts` loads the `admin.ts` files, and `00.knit-tasks.ts` starts the in-server task worker when the database backend is used.

## The CLI

`pnpm manage` loads your app's `nuxt.config` with Nuxt's own loader, so it sees exactly the layers the app sees. It merges their schemas for drizzle-kit (`makemigrations`/`migrate`) and the REPLs, and binds `useModel` to its own database connection, so model meta and signals behave as they do on the server. The model registry lives on `globalThis`, so both runtimes share it.

## See also

- [AGENTS.md](../AGENTS.md)
- [Getting started](getting-started.md)
