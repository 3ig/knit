# Troubleshooting

Start with `pnpm check`; it catches most problems below.

Start with `pnpm check`. It catches most of the problems below.

| Symptom | Fix |
| --- | --- |
| `… is in use by process N` | Stop `pnpm dev` (or the other `manage` command), then retry. `migrate`, `showmigrations`, `removemigration` and `check` work while `pnpm dev` runs |
| `drizzle-kit has to ask whether a table or column was renamed…` | `makemigrations` needs an answer and has no terminal (CI, an agent): run it in a terminal, or add the new column, migrate, then drop the old one |
| `relation "…" does not exist` | `pnpm manage makemigrations`, then restart `pnpm dev` (or run `pnpm manage migrate`) |
| `Failed to load tsconfig '…/.nuxt/tsconfig.app.json'` | A layer hasn't generated its types yet. Run `pnpm install` (every layer runs `nuxt prepare` on install) |
| `/admin` keeps sending you to setup | No user has the `admin` role yet. Finish the wizard or run `pnpm manage createsuperuser` |
| Admin shows "No models registered" | Check that the layer is in `extends` and has a root-level `admin.ts`, then restart `pnpm dev` |
| Admin layout doesn't render | `app/app.vue` must wrap `<NuxtPage />` in `<NuxtLayout>` inside `<UApp>` |
| Types for a new layer don't resolve | The layer needs `drizzle-orm` in its `package.json` (`startapp` adds it). Run `pnpm install` |

## See also

- [Configuration](configuration.md)
- [`manage` CLI](cli.md)
