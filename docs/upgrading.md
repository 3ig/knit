# Upgrading Knit

Knit is three npm packages released together with one version number: `@knit-framework/core` (the core layer), `@knit-framework/cli` (the `knit` command behind `pnpm manage`) and `create-knit` (the project generator). Your apps, migrations and settings live in your project and are never touched by an upgrade.

## One command: `pnpm manage upgrade`

From Knit 0.6 on, one command does the upgrade, on a clean git tree, as one diff you can review:

```bash
pnpm manage upgrade            # to the latest version (or: pnpm manage upgrade 0.7.0)
git diff                       # review
pnpm typecheck && pnpm test
pnpm manage migrate            # or restart pnpm dev
```

It:

1. **Bumps the packages:** every `@knit-framework/*` dependency in the workspace, to the same version.
2. **Runs the codemods** for every release between your version and the new one: renamed imports, environment variables, routes and settings keys, in the files git tracks (never `node_modules`, migrations or the changelog).
3. **Updates the template files Knit owns** in your project: the agent skills in `.claude/skills/`, `llms.txt`, `CLAUDE.md` and the MCP configs. Files you usually edit (`AGENTS.md`, the CI workflow, `docker/`, `eslint.config.mjs`) are never overwritten: when yours differ from the new version's, the new copies go to `.knit/upgrade/<version>/` for you to compare.
4. **Generates the migration for Knit's tables**, when the release changed them (`knit_task`, `auth_*`, …).
5. **Lists what's left to do by hand:** environment variables at your hosting provider, proxy rules, changes that need judgement.

Afterwards, restart whatever still runs the old version: the dev server, `pnpm manage worker` and the `knit` MCP server (`pnpm manage mcp`, which your editor or agent started; reconnect it there). A process started before the upgrade keeps loading the old version's files, and the MCP tools fail with `Cannot find module …/@knit-framework/cli@<old version>/…`.

`--dry-run` changes nothing and prints what would happen. The version your project's template files match is recorded as `"knit": { "template": "…" }` in the root `package.json`; `pnpm manage check` warns when it is behind the installed packages.

### From 0.5 or older

Those versions have no `upgrade` command yet. Bump the packages by hand, then let the new command do the rest, telling it where you came from:

```bash
pnpm up -r "@knit-framework/*" --latest
pnpm manage upgrade --from 0.5.0     # the version you were on
```

### By hand

What the command does, step by step, if you'd rather:

1. **Read the [changelog](../CHANGELOG.md)** for every version you skip. Entries that need action from you are marked **Upgrade note**.
2. **Bump the packages.** `pnpm up -r "@knit-framework/*" --latest` updates every workspace package that depends on Knit: `apps/web`, each layer, and the root. Keep them on the same version; `pnpm manage check` warns when they differ.
3. **Migrate Knit's tables.** Knit's own tables (`auth_*`, `admin_log_entry`, `knit_task*`) are part of your project's migrations, next to your own tables. When a release changes them, `pnpm manage makemigrations --check` fails. Generate the migration (`pnpm manage makemigrations --name knit_0_6_0`), review it (`--dry-run` shows the SQL first), commit it and apply it.
4. **Check and test.** `pnpm manage check` validates the schema, admin options and settings against the new version. `pnpm manage check --deploy` covers production.

Versions before 1.0 may change APIs in minor releases (0.3 → 0.4). Patch releases (0.3.0 → 0.3.1) never need code changes.

## What counts as public

The [API reference](reference/index.md) is the public API, and says how many names that is. Until 1.0:

- A name **listed there** changes only with a changelog entry and, when you have to do something, a step in `pnpm manage upgrade`.
- A name **marked Experimental** there is public but young, and may change in a minor release.
- Anything **not listed** is Knit's own plumbing, even when it can be imported (exports tagged `@internal`, the `kernel` import paths). It changes without notice; if you need one, open an issue so it can become public.

## Read the docs for your version

The guides describe one Knit version. The [documentation site](https://3ig.github.io/knit/) shows the latest release; its version switcher (in the header) opens the same page for an older release (`/knit/v0.4/`) or for `main`, which may describe changes not released yet (`/knit/next/`). Your project needs no site: `@knit-framework/core` carries the guides of its own version (`node_modules/@knit-framework/core/docs`), and the project's `llms.txt` and the [`knit` MCP server](ai-agents.md)'s `knit_docs` and `knit_reference` tools read them there, so a coding agent always reads the docs of the version you have installed. After an upgrade, they describe the new version.

## 0.12 → 0.13: sign-up is off unless you turn it on

`knit.accounts.allowSignup` now defaults to `false`, and `knit.accounts.enabled: false` closes sign-up too (it didn't before). If visitors should create their own accounts, say so in `apps/web/app/app.config.ts`:

```ts
export default defineAppConfig({
  knit: { accounts: { allowSignup: true } },
})
```

Without it, `/accounts/signup` answers 404, `POST /api/auth/sign-up/email` is refused and social and OpenID Connect providers sign in existing users only. Existing users, the admin's **Add user**, the setup wizard and `pnpm manage createsuperuser` are not affected. `pnpm manage upgrade` lists this step, and `pnpm manage check --deploy` reports whether sign-up is open.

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
