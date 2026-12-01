# KNIT_E1202: A migration file is missing

The migration journal lists a migration whose `.sql` file isn't there.

## What you see

When migrations are applied (by `pnpm dev`, `pnpm manage migrate` or a server with auto-migrate):

```text
Migration 0004_add_products.sql is missing from /Users/me/code/my-shop/apps/web/server/database/migrations.
```

From a production build:

```text
[knit:db] Migration 0004_add_products.sql is listed in the journal but missing from the build. Rebuild the app (pnpm build) so its migrations are bundled again.
```

## Why

`pnpm manage makemigrations` writes three things per migration: `<tag>.sql`, a snapshot in `meta/`, and an entry in `meta/_journal.json`. Knit reads the journal to know which migrations exist, then reads each pending migration's SQL. If the journal names a file that is gone, Knit stops before applying anything rather than skip a step of your schema history.

Common causes: the `.sql` file was deleted or not committed while `meta/_journal.json` was, a merge kept the journal entry but lost the file, `NUXT_KNIT_MIGRATIONS_DIR` points at an outdated copy, or the build was made before the migration existed.

## How to fix it

- Restore the file from version control:

```bash
git status apps/web/server/database/migrations
git checkout -- apps/web/server/database/migrations/0004_add_products.sql
```

- If the migration was never applied anywhere and you don't want it, remove it cleanly (the newest one only), then generate again:

```bash
pnpm manage removemigration 0004
pnpm manage makemigrations
```

- In production, rebuild so the build bundles every migration (`pnpm build`), or fix `NUXT_KNIT_MIGRATIONS_DIR`.

## See also

- [`manage` CLI: Migrations](../cli.md#migrations)
- [All error codes](index.md)
