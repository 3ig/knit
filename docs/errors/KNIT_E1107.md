# KNIT_E1107: The configured app folder doesn't exist

The `"knit"` block in the root `package.json` points at an app folder that isn't there.

## What you see

```text
Configured app "apps/web" does not exist at /Users/me/code/my-shop/apps/web.
```

## Why

`pnpm manage` reads the `"knit"` settings from the root `package.json`. `app` is the Nuxt app that extends your layers (default `apps/web`), relative to that file. The CLI reads the app's `.env`, its `nuxt.config.ts` and its migrations folder from there, so it can't do anything if the folder is missing.

This happens when the app folder was renamed or moved (`apps/web` → `apps/site`), when `app` has a typo, or when a project without a `"knit"` key falls back to the default `apps/web` because it has a `pnpm-workspace.yaml`.

## How to fix it

Point `app` at the folder that holds your Nuxt app's `nuxt.config.ts`:

```json [package.json]
"knit": { "app": "apps/site", "layersDir": "layers", "migrationsDir": "server/database/migrations" }
```

Or move the app back to the configured path. Then check:

```bash
pnpm manage check
```

If you ran the command inside another pnpm workspace that isn't a Knit project, run it from your Knit project instead.

## See also

- [Project settings](../configuration.md#project-settings)
- [All error codes](index.md)
