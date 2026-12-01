# KNIT_E1210: A table doesn't exist in the database

A query used a table that is in your schema but not in the database.

## What you see

In the `pnpm dev` log or `pnpm manage` output, a Postgres error followed by a hint:

```text
GET /api/products 500: Failed query: select "id", "name" from "shop_product"
Hint: Table "shop_product" does not exist yet. Run `pnpm manage makemigrations`, then restart `pnpm dev` (it applies pending migrations) or stop it and run `pnpm manage migrate`.
See KNIT_E1210 · https://3ig.github.io/knit/docs/errors/KNIT_E1210
```

The original Postgres message is `relation "shop_product" does not exist`.

## Why

Your code knows the table from `schema.ts`, but tables are created by migrations. A new table needs two steps: `makemigrations` writes the SQL, and `migrate` (or `pnpm dev` on start) runs it. Until both have happened, Postgres has no such table.

It also happens when the code runs against another database than the one you migrated, such as a fresh PGlite folder, a different `DATABASE_URL`, or a production server with `NUXT_KNIT_AUTO_MIGRATE=never` that was deployed without running `migrate`.

## How to fix it

```bash
pnpm manage makemigrations
pnpm manage migrate
```

`migrate` works while `pnpm dev` runs. Check the result:

```bash
pnpm manage showmigrations
```

In production, run `pnpm manage migrate` as a release step, or set `NUXT_KNIT_AUTO_MIGRATE=always`. In tests, `createTestDatabase()` applies the project's migrations, so generate the migration before testing a new table.

## See also

- [`manage` CLI: Migrations](../cli.md#migrations)
- [Deployment checklist](../deployment/index.md#checklist)
- [All error codes](index.md)
