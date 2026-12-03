# AGENTS.md: building an app with Knit

Knit is a batteries-included full-stack TypeScript framework on Nuxt 4: **layers are apps**, **Drizzle tables are models**, the **admin is generated**, and **`pnpm manage`** is the CLI. Humans read [`README.md`](README.md) and the guides in [`docs/`](docs/README.md).

Changing the framework itself (`packages/core`, `packages/cli`)? Also read [`packages/core/AGENTS.md`](packages/core/AGENTS.md).

## 1. Learn the project first

Don't read files to find out what exists. Ask Knit:

- **MCP:** the `knit` server (`.mcp.json`, `.cursor/mcp.json`, `.vscode/mcp.json`) has read-only tools with structured output:
  - `knit_describe`: apps, models with columns, foreign keys and `with:` relations, admin, resources and their permission rules, tasks, channels, routes, commands, migrations. Pass `section` to get one part.
  - `knit_model`, `knit_resource`: one model; one resource with its endpoints and permission rules.
  - `knit_routes`, `knit_openapi`: pages, API routes and resource endpoints; the resources' OpenAPI document.
  - `knit_check`: run after changes. `knit_doctor`: when the environment seems broken (Node, packages, database, ports), then every check.
  - `knit_reference`: the exact signature, import path, options and example of any Knit function, type, component, setting or command, e.g. `{ "symbol": "defineResource" }`. Use it instead of reading Knit's source.
  - `knit_migrations`, `knit_migration_plan`, `knit_pending_migration_sql`, `knit_sqlmigrate`.
  - `knit_docs`: the guides, e.g. `{ "topic": "models" }`. Also as MCP resources: `knit://docs/{topic}`, `knit://describe`, `knit://agents`.
- **Error codes:** an error with a code (`KNIT_E1203`) has a page that says why and how to fix it: read it with `knit_docs { "topic": "errors/KNIT_E1203" }` before changing code.
  - With `pnpm dev` running: `knit_errors` (recent server errors with hints and codes), `knit_outbox` (sent emails, e.g. a reset link), `knit_tasks` (task runs and the queue).
  - Only when the server runs with `--allow-writes`: `knit_startapp`, `knit_generate`, `knit_makemigrations`, `knit_migrate`. Each takes `dryRun: true` to see what it would do first.
- **CLI:** `pnpm -s manage describe --json` (the same document; `--section <name>` for one part), `routes --json`, `openapi`, `check --json`, `showmigrations --json`, `runtask --json`. Commands that change things take `--json` too (`startapp`, `generate`, `makemigrations`, `migrate`, …). `-s` keeps pnpm's banner out of the JSON.
- **Library docs:** the `nuxt`, `nuxt-ui` and `better-auth` MCP servers. Use them instead of guessing APIs.

## 2. Where code goes

| You want | Put it in |
| --- | --- |
| A new app | `pnpm manage startapp <name>` → `layers/<name>/` with a model, admin, API, page, seed, command and test (adds it to `apps/web/nuxt.config.ts` `extends`) |
| One more file in an app | `pnpm manage generate <resource\|task\|channel\|command\|test\|page> <app> <name> [--table <export>]`: start from the generated file instead of writing it from scratch |
| Models | `layers/<app>/server/database/schema.ts` (tables named `<app>_<model>`, `relations()` next to them) |
| Model options | `defineModelMeta(table, { verboseName, ordering, searchFields, softDelete, history, search, policy })` below the tables in `schema.ts`. Say them once: the admin and every resource use the names, order and search fields unless they set their own |
| Admin | `layers/<app>/admin.ts` → `registerAdminModel(table, { listDisplay, searchFields, … })`; `registerAdminPage`, `registerDashboardCard`; your admin components in `layers/<app>/app/admin/*.vue` (widgets, computed columns, panels, cards) |
| A public REST API + forms | `layers/<app>/server/resources/<name>.ts` → `export default defineResource(table, { permissions, … })`; `<KnitModelForm resource="…">` in pages |
| Pages / components | `layers/<app>/app/pages/**`, `app/components/**` (Nuxt conventions) |
| Server endpoints | `layers/<app>/server/api/**` → `export default defineEndpoint({ permission, body, response, handler })` from `@knit-framework/core/endpoints` (validated, permission-checked, in the OpenAPI document). `useDB()`, `tables`, `useModel()` are auto-imported |
| Background / scheduled work | `layers/<app>/server/tasks/*.ts` → `defineTask` from `@knit-framework/core/tasks` |
| Realtime | `layers/<app>/server/channels/*.ts` → `defineChannel`; `broadcastModel` in the schema |
| CLI commands / seeds | `layers/<app>/commands/<name>.ts` (`defineManageCommand`), `server/database/seed.ts` (`defineSeed`) |
| Translations | `layers/<app>/i18n/locales/{en,de,es}.json` |
| Settings | `apps/web/nuxt.config.ts`, env vars in `apps/web/.env` (see `apps/web/.env.example`) |

Don't edit `packages/core` or `packages/cli` to build an app. Never edit generated files: `.nuxt/**`, `apps/web/.knit/**`, and the migrations in `apps/web/server/database/migrations/**` (regenerate them instead).

## 3. Conventions

- **App label:** `knit: { app: 'shop' }` in the layer's `nuxt.config.ts` (default: the layer name in snake_case). Every table is `<label>_<model>`, and permissions are `<label>.<view|add|change|delete>_<model>`. Knit refuses to start (and `makemigrations` refuses to write) when a table lacks the prefix or two apps clash.
- **Writes go through `useModel(table)`** (validators, `clean()`, signals, one transaction). Raw `useDB()` is for reads and bulk work. In schema files, signal receivers and `clean()` must use the `db` they are given.
- **Cross-app references** import the table: `import { user } from '@knit-framework/core/schema'`.
- **Permissions on the server:** `requirePermission(event, 'shop.change_product')`. In the UI, `useAuth().can(perm)` is display-only.
- **Row-level rules** ("users change only their own rows") are a `policy` in the model's meta, not checks in each route. In your own routes, act as the user so it applies: `useModel(table).as(await requestActor(event))`; plain `useModel(table)` and `useDB()` skip it. See `docs/permissions.md`.
- **Soft delete:** a model with `softDelete` in its meta keeps deleted rows in the table. `useModel`, the admin and resources skip them; a raw `useDB()` query does not, so add `notDeletedWhere(table)` to its `where` (`pnpm manage describe` shows which models: `soft delete (deletedAt)`).
- **Sessions are cached for reads** (60 s, `NUXT_KNIT_AUTH_SESSION_CACHE`): `requireAuth`/`requirePermission` in a `GET` handler may see a session up to a minute old; writes, the admin API and anything after the user's own write are always fresh. See `docs/auth.md#session-cache` before relying on an instant ban in a `GET`.
- **Which permission goes where** (model permissions, admin switches, resource and endpoint rules, row policies): the table at the top of `docs/permissions.md`.
- **Public API only:** use what the API reference lists (`knit_reference`, `docs/reference/`). An export tagged `@internal` or missing from the reference is Knit's plumbing and may change in any release; one marked Experimental may change in a minor release.
- **Custom JSON routes use `defineEndpoint`**, not a bare `defineEventHandler`: it requires a `permission`, validates `body`/`query`/`params` with zod (`z` comes from `@knit-framework/core/endpoints`; query and params arrive as strings, so `z.coerce`), answers with the same 422 `data.issues` as model validation, and lists the route in `/api/r/openapi.json`. Plain handlers are for non-JSON routes (downloads, redirects, raw-body webhooks). See `docs/endpoints.md`.
- **Resources default to deny for writes.** List `fields` explicitly for public APIs. Server-set values (e.g. `authorId`) belong in `beforeCreate`.
- **Files outside Nitro** (tasks, commands, seeds) don't get auto-imports: import from `@knit-framework/core/*` and use the `db`/`ctx.db` you are given.
- **UI strings** go through `t()`; a literal `{`, `}`, `@` or `|` in a locale message breaks the whole language.
- **Logging:** `useLogger('scope')` in server code, never `console.*`.

## 4. Recipes

Step-by-step procedures for common jobs. Claude Code loads them as skills; any other agent can read and follow the file:

- Add or change a model: [`.claude/skills/knit-add-model/SKILL.md`](.claude/skills/knit-add-model/SKILL.md)
- Add a public API and forms: [`.claude/skills/knit-add-api/SKILL.md`](.claude/skills/knit-add-api/SKILL.md)
- Add a permission and grant it: [`.claude/skills/knit-add-permission/SKILL.md`](.claude/skills/knit-add-permission/SKILL.md)
- Add sign-in options (providers, OpenID Connect, two-factor, passkeys): [`.claude/skills/knit-add-sign-in/SKILL.md`](.claude/skills/knit-add-sign-in/SKILL.md)
- Add or translate UI strings: [`.claude/skills/knit-add-translation/SKILL.md`](.claude/skills/knit-add-translation/SKILL.md)
- Add a background or scheduled task: [`.claude/skills/knit-add-task/SKILL.md`](.claude/skills/knit-add-task/SKILL.md)
- Write an end-to-end test: [`.claude/skills/knit-write-e2e-test/SKILL.md`](.claude/skills/knit-write-e2e-test/SKILL.md)
- Deploy to production: [`.claude/skills/knit-deploy/SKILL.md`](.claude/skills/knit-deploy/SKILL.md)

## 5. Change → verify loop

```bash
pnpm -s manage check --json              # schema, admin field names, settings, layers, migrations (or MCP: knit_check)
pnpm manage makemigrations --name <slug> # after a schema change; --dry-run to preview
pnpm manage migrate                      # works while pnpm dev runs; pnpm dev also applies on start
pnpm typecheck                           # must pass
pnpm lint                                # ESLint (projects created with `pnpm create knit`)
pnpm manage test --unit                  # fast; pnpm test runs e2e too (builds the app)
```

- **No restart needed for new files:** a running `pnpm dev` picks up a new schema, `admin.ts`, resource, task or channel by itself, and applies new migrations when it reloads (or run `pnpm manage migrate`). Only a new locale file needs a `pnpm dev` restart.
- **Without a terminal**, `makemigrations` can't answer drizzle-kit's "renamed or new?" question. Split the change: add the new column, migrate, then remove the old one.
- **PGlite is single-process.** `migrate`, `showmigrations`, `removemigration` and `check` go through a running `pnpm dev`. `shell`, `createsuperuser`, `loaddata` and similar need it stopped.
- **No terminal, no prompts.** `flush`, `createsuperuser` and `changepassword` fail instead of asking: pass `--no-input` (passwords come from `KNIT_SUPERUSER_PASSWORD` / `KNIT_NEW_PASSWORD`).
- **Undo an unapplied `makemigrations`** with `pnpm manage removemigration`.
- **Tests:** `createTestDatabase`, `defineFactory`, `createTestClient` from `@knit-framework/core/testing`; app tests in `layers/<app>/test/*.test.ts`. See `docs/testing.md`.
- **Admin or API changes:** sign in at `/admin` and try list, create (including a validation error), edit and delete.

## 6. Gotchas

- **Relational queries need `relations()`.** `with: { author: true }` fails without a relation named `author`.
- **Resources** must be *exported*. `_choices` for a foreign key goes through the target table's resource (no resource, no choices).
- **Realtime channels are default-deny:** a channel without `authorize` needs a signed-in user. `broadcastModel` fires after commit, for `useModel` writes only.
- **CSRF:** cookie-carrying cross-site `POST`/`PUT`/`PATCH`/`DELETE` to `/api/**` get 403. With curl, send no `Origin` or the server's own origin. Webhooks go in `NUXT_KNIT_SECURITY_CSRF_EXEMPT`.
- **Writes are rate limited:** 120 a minute per caller on resources and endpoints, 30 uploads; over it is a 429 with `Retry-After`. A route's own `rateLimit` replaces the default; a test suite that hammers writes sets `NUXT_KNIT_RATE_LIMIT_ENABLED=false`.
- **API tokens** (`Authorization: Bearer knit_…`, off until `NUXT_KNIT_AUTH_API_TOKENS_ENABLED=true`) act as a user, ignore cookies, and are refused on `/api/_admin`, `/api/auth` and realtime. Your handlers need no changes: `requireAuth`, permissions and policies see the token's user.
- **`queueMail()` in requests, `sendMail()` in scripts:** `sendMail()` throws when the mailer fails; `queueMail()` and `template.queue()` never do.
- **Cursor pages have no `total`:** `?cursor=`, `paginateCursor()` and `useResource().infinite()` return `next` instead. Keep `list()` / `paginate()` where you show page numbers.
- **Vue's `useModel` shadows Knit's** in typechecking. In server files, import it explicitly from `@knit-framework/core/models`.
- **Two dev servers on `localhost`** share cookies across ports. Use `http://<name>.localhost:<port>`.
- **Drizzle renders columns unqualified inside `` sql`…` ``.** In correlated subqueries, write table-qualified names.

More: [`docs/troubleshooting.md`](docs/troubleshooting.md), and the error hints Knit logs next to common errors.
