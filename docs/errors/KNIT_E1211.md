# KNIT_E1211: A column doesn't exist in the database

A query used a column that is in your schema but not in the database table.

## What you see

In the `pnpm dev` log or `pnpm manage` output, a Postgres error followed by a hint:

```text
GET /api/products 500: Failed query: select "id", "name", "slug" from "shop_product"
Hint: Column "slug" is in your schema but not in the database. Run `pnpm manage makemigrations`, then restart `pnpm dev` or run `pnpm manage migrate`.
See KNIT_E1211 · https://3ig.github.io/knit/docs/errors/KNIT_E1211
```

The original Postgres message is `column "slug" does not exist` (or `column "slug" of relation "shop_product" does not exist`).

## Why

Drizzle builds every query from your `schema.ts`, so a column you added there is selected right away. The database only gets it when a migration adds it: `makemigrations` writes the SQL and `migrate` (or `pnpm dev` on start) applies it. In between, every query on that table fails.

It also happens after renaming a column in `schema.ts` without a migration, or when running against a database that hasn't had the latest migrations applied (another PGlite folder, another `DATABASE_URL`, a production server deployed without `migrate`).

## How to fix it

```bash
pnpm manage makemigrations
pnpm manage migrate
```

If you renamed the column, `makemigrations` asks whether it was a rename; answer yes to keep the data ([KNIT_E1208](KNIT_E1208.md) if there is no terminal).

When adding a `notNull()` column to a table that has rows, give it a `.default(…)`, or the migration fails on the existing rows.

In production, run `pnpm manage migrate` as a release step, or set `NUXT_KNIT_AUTO_MIGRATE=always`.

## See also

- [`manage` CLI: Migrations](../cli.md#migrations)
- [All error codes](index.md)
