# KNIT_E1206: There are no migrations yet

A command needs an existing migration, and the app's migrations folder has none.

## What you see

```text
No migrations in /Users/me/code/my-shop/apps/web/server/database/migrations.
```

## Why

Migrations live in the app's migrations folder (`server/database/migrations` by default, set by `"knit".migrationsDir` in the root `package.json`). The list of migrations is `meta/_journal.json` in that folder, which `pnpm manage makemigrations` creates. When the journal is missing or empty, there is nothing to remove or edit.

You see this when the folder was never generated, when it was deleted, or when `"knit".app` or `"knit".migrationsDir` point somewhere other than where your migrations are.

## How to fix it

- Create the first migration from your schemas, then apply it:

```bash
pnpm manage makemigrations --name initial
pnpm manage migrate
```

- If you expected migrations to be there, check the path in the message against your project. Restore the folder from version control if it was deleted:

```bash
git checkout -- apps/web/server/database/migrations
```

- If the path is wrong, fix the settings in the root `package.json`:

```json
"knit": { "app": "apps/web", "layersDir": "layers", "migrationsDir": "server/database/migrations" }
```

`pnpm manage showmigrations` lists the migrations Knit finds.

## See also

- [`manage` CLI: Migrations](../cli.md#migrations)
- [Project settings](../configuration.md#project-settings)
- [All error codes](index.md)
