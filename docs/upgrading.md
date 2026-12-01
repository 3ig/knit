# Upgrading Knit

Knit is three npm packages released together with one version number: `@knit-framework/core` (the core layer), `@knit-framework/cli` (the `knit` command behind `pnpm manage`) and `create-knit` (the project generator). Your apps, migrations and settings live in your project and are never touched by an upgrade.

## The upgrade, step by step

```bash
pnpm up "@knit-framework/*" --latest                    # @knit-framework/core in apps/web and your layers, @knit-framework/cli at the root
pnpm manage makemigrations --check            # did Knit's own tables change?
pnpm manage makemigrations --name knit_0_4_1  # only if the check said so
pnpm manage migrate                           # (or restart pnpm dev, which applies pending migrations)
pnpm manage check
pnpm typecheck && pnpm test
```

1. **Read the [changelog](../CHANGELOG.md)** for every version you skip. Entries that need action from you are marked **Upgrade note**.
2. **Bump the packages.** `pnpm up "@knit-framework/*" --latest` updates every workspace package that depends on Knit: `apps/web`, each layer, and the root. Keep them on the same version; `pnpm manage check` warns when they differ.
3. **Migrate Knit's tables.** Knit's own tables (`auth_*`, `admin_log_entry`, `knit_task*`) are part of your project's migrations, next to your own tables. When a release changes them, `makemigrations --check` fails. Generate the migration in your project, review it (`--dry-run` shows the SQL first), commit it and apply it.
4. **Check and test.** `pnpm manage check` validates the schema, admin options and settings against the new version. `pnpm manage check --deploy` covers production.

Versions before 1.0 may change APIs in minor releases (0.3 → 0.4). Patch releases (0.3.0 → 0.3.1) never need code changes.

## 0.3 → 0.4: one name everywhere

0.4.0 replaces the leftover `framework` name with `knit`. Rename these in your project (search and replace is enough):

| 0.3 | 0.4 |
| --- | --- |
| `#framework/…` imports (`#framework/schema`, `#framework/resources-types`, …) | `#knit/…` |
| `Framework.Database`, `Framework.Schema` | `Knit.Database`, `Knit.Schema` |
| `NUXT_FRAMEWORK_DATA_DIR`, `NUXT_FRAMEWORK_AUTO_MIGRATE`, `NUXT_FRAMEWORK_ALLOW_SETUP`, `NUXT_FRAMEWORK_MIGRATIONS_DIR` | `NUXT_KNIT_DATA_DIR`, `NUXT_KNIT_AUTO_MIGRATE`, `NUXT_KNIT_ALLOW_SETUP`, `NUXT_KNIT_MIGRATIONS_DIR` |
| `FRAMEWORK_SUPERUSER_PASSWORD`, `FRAMEWORK_NEW_PASSWORD` | `KNIT_SUPERUSER_PASSWORD`, `KNIT_NEW_PASSWORD` |
| `"framework": { … }` in the root `package.json` | `"knit": { … }` |
| `/api/_framework/…` (health check, uploads, setup) | `/api/_knit/…` |
| `apps/web/.framework/` in `.gitignore` | `apps/web/.knit/` |
| `runtimeConfig.framework` in your own code | `runtimeConfig.knit` |

Check your deployment too: environment variables, the container health check URL (`/api/_knit/health`) and any proxy rules that name `/api/_framework`. `pnpm manage check` reports any old environment variable names and the old `package.json` key.

## Deploying an upgrade

The upgrade is an ordinary code change: commit the lockfile, the new migration and any code changes, then deploy as usual. The server applies the migration on start when `NUXT_KNIT_AUTO_MIGRATE=always` (the Docker image's default). Otherwise run `pnpm manage migrate` as a release step. On Postgres, instances that start together take turns, so each migration runs once.

## Removing the example apps

Projects created with `--examples` contain `layers/example-blog` and `layers/example-dashboard`. To remove them:

1. Delete both folders, plus `apps/web/app/pages/platform.vue` and `apps/web/server/api/demo/`.
2. Remove them from `extends` in `apps/web/nuxt.config.ts` and from `dependencies` in `apps/web/package.json`.
3. `pnpm install`, then `pnpm manage makemigrations --name remove_examples` and `pnpm manage migrate`. The migration drops the blog tables, so their data is gone.

## See also

- [Changelog](../CHANGELOG.md)
- [Deployment](deployment/index.md)
- [`manage` CLI](cli.md)
