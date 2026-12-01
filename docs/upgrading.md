# Upgrading Knit

Knit is three npm packages released together with one version number: `@knit-framework/core` (the core layer), `@knit-framework/cli` (the `knit` command behind `pnpm manage`) and `create-knit` (the project generator). Your apps, migrations and settings live in your project and are never touched by an upgrade.

## The upgrade, step by step

```bash
pnpm up "@knit-framework/*" --latest                    # @knit-framework/core in apps/web and your layers, @knit-framework/cli at the root
pnpm manage makemigrations --check            # did Knit's own tables change?
pnpm manage makemigrations --name knit_0_3_0  # only if the check said so
pnpm manage migrate                           # (or restart pnpm dev, which applies pending migrations)
pnpm manage check
pnpm typecheck && pnpm test
```

1. **Read the [changelog](../CHANGELOG.md)** for every version you skip. Entries that need action from you are marked **Upgrade note**.
2. **Bump the packages.** `pnpm up "@knit-framework/*" --latest` updates every workspace package that depends on Knit: `apps/web`, each layer, and the root. Keep them on the same version; `pnpm manage check` warns when they differ.
3. **Migrate Knit's tables.** Knit's own tables (`auth_*`, `admin_log_entry`, `knit_task*`) are part of your project's migrations, like Django's `contrib` apps. When a release changes them, `makemigrations --check` fails. Generate the migration in your project, review it (`--dry-run` shows the SQL first), commit it and apply it.
4. **Check and test.** `pnpm manage check` validates the schema, admin options and settings against the new version. `pnpm manage check --deploy` covers production.

Versions before 1.0 may change APIs in minor releases (0.3 → 0.4). Patch releases (0.3.0 → 0.3.1) never need code changes.

## Deploying an upgrade

The upgrade is an ordinary code change: commit the lockfile, the new migration and any code changes, then deploy as usual. The server applies the migration on start when `NUXT_FRAMEWORK_AUTO_MIGRATE=always` (the Docker image's default). Otherwise run `pnpm manage migrate` as a release step. On Postgres, instances that start together take turns, so each migration runs once.

## Projects created by cloning the repository

Projects started before `create-knit` (a clone or `giget` copy of this repository) carry Knit's source in `packages/core` and `packages/cli`. Move them to the npm packages once, then upgrade as above:

1. Delete `packages/core` and `packages/cli`, and remove `packages/*` from `pnpm-workspace.yaml`.
2. Rename the imports from `@framework/core` to `@knit-framework/core` (`@framework/*` was the pre-npm name):
   ```bash
   grep -rl "@framework/" layers apps | xargs sed -i '' 's#@framework/core#@knit-framework/core#g'   # macOS; drop '' on Linux
   ```
3. In `apps/web/package.json` and each layer's `package.json`, depend on `"@knit-framework/core": "^<version>"` instead of `workspace:*`.
4. In the root `package.json`, add `"@knit-framework/cli": "^<version>"` to `devDependencies` and set `"manage": "knit"` in `scripts`.
5. `pnpm install`, then `pnpm manage makemigrations --check`. It should report no changes if you were on the same version. Then run `pnpm manage check`.

Changes you made inside `packages/core` are lost in step 1. Move them into your project first: a page, component, layout or translation with the same name in `apps/web` (or a layer) overrides the one from Knit.

## Removing the example apps

Projects created with `--examples` contain `layers/example-blog` and `layers/example-dashboard`. To remove them:

1. Delete both folders, plus `apps/web/app/pages/platform.vue` and `apps/web/server/api/demo/`.
2. Remove them from `extends` in `apps/web/nuxt.config.ts` and from `dependencies` in `apps/web/package.json`.
3. `pnpm install`, then `pnpm manage makemigrations --name remove_examples` and `pnpm manage migrate`. The migration drops the blog tables, so their data is gone.

## See also

- [Changelog](../CHANGELOG.md)
- [Deployment](deployment.md)
- [`manage` CLI](cli.md)
