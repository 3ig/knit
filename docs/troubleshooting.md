# Troubleshooting

Start with `pnpm manage doctor`: it checks the machine (Node, pnpm, installed packages, ports, the database) and then the project, and catches most of the problems below. An error with a code like `KNIT_E1203` has its own page in [Error codes](errors/index.md). Knit also logs a **Hint** line next to the errors marked ★, in the `pnpm dev` terminal and in `pnpm manage` output.

| Symptom | Fix |
| --- | --- |
| `… is in use by process N` | Stop `pnpm dev` (or the other `manage` command), then retry. `migrate`, `showmigrations`, `removemigration` and `check` work while `pnpm dev` runs |
| `drizzle-kit has to ask whether a table or column was renamed…` | `makemigrations` needs an answer and has no terminal (CI, an agent): run it in a terminal, or add the new column, migrate, then drop the old one |
| ★ `relation "…" does not exist` | The table isn't in the database yet: `pnpm manage makemigrations`, then `pnpm manage migrate` (or restart `pnpm dev`, which applies pending migrations) |
| ★ `column "…" does not exist` | The column is in your schema but not in the database: `pnpm manage makemigrations`, then `pnpm manage migrate` |
| ★ `Cannot read properties of undefined (reading 'referencedTable')` | A query uses `with: { … }` for a relation that isn't defined. Add `relations(table, …)` next to the table in its `schema.ts` (see [Models & data](models.md)) |
| `403` on `POST`/`PUT`/`PATCH`/`DELETE` to `/api/**` | The CSRF guard rejects cross-site requests that carry the session cookie. From your own pages `$fetch` just works; with curl, send no `Origin` header or the server's own. Webhooks: `NUXT_KNIT_SECURITY_CSRF_EXEMPT` (see [Security](security.md)) |
| `401` when subscribing to a realtime channel | Channels are closed by default: a channel without `authorize` needs a signed-in user, and a name that matches no `defineChannel()` is refused (see [Realtime](realtime.md)) |
| `pnpm test` says "No test files found" | Add a test (`pnpm manage generate test <app> <name>`), or set `passWithNoTests` in `vitest.config.ts` |
| Types look stale after pulling or switching branches | Regenerate them: `pnpm install` (runs `nuxt prepare` in every layer), then restart the TypeScript server in your editor |
| A setting from `.env` is ignored | The file is `apps/web/.env` (not the repository root), and names are `NUXT_KNIT_…`; `pnpm manage check --deploy` lists what production needs (see [Configuration](configuration.md)) |
| `Failed to load tsconfig '…/.nuxt/tsconfig.app.json'` | A layer hasn't generated its types yet. Run `pnpm install` (every layer runs `nuxt prepare` on install) |
| `/admin` keeps sending you to setup | No user has the `admin` role yet. Finish the wizard or run `pnpm manage createsuperuser` |
| Admin shows "No models registered" | Check that the layer is in `extends` and has a root-level `admin.ts` (`pnpm manage check` lists the registrations) |
| Admin layout doesn't render | `app/app.vue` must wrap `<NuxtPage />` in `<NuxtLayout>` inside `<UApp>` |
| Types for a new layer don't resolve | The layer needs `drizzle-orm` in its `package.json` (`startapp` adds it). Run `pnpm install` |

## See also

- [Configuration](configuration.md)
- [`manage` CLI](cli.md)
